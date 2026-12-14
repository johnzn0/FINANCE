import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authError } from '@/test/supabaseAuthMock'

const mock = vi.hoisted(() => ({ value: null as unknown as ReturnType<typeof import('@/test/supabaseAuthMock').createSupabaseAuthMock> }))

vi.mock('@/lib/supabase', async () => {
  const { createSupabaseAuthMock } = await import('@/test/supabaseAuthMock')
  mock.value = createSupabaseAuthMock()
  return { supabase: mock.value.supabase }
})
vi.mock('./AuthContext', () => ({ useAuth: () => ({ signIn: vi.fn() }) }))

const { ForgotPasswordPage, RESET_SENT_MESSAGE } = await import('./ForgotPasswordPage')
const { ResetPasswordPage, PASSWORD_CHANGED_MESSAGE } = await import('./ResetPasswordPage')
const { LoginPage } = await import('./LoginPage')

const auth = () => mock.value.supabase.auth
const session = (id: string) => ({ user: { id }, access_token: 't' })

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/entrar" element={<LoginPage />} />
          <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
          <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** Simula a abertura do link do e-mail: o Supabase cria a sessão e emite PASSWORD_RECOVERY. */
function openRecoveryLink() {
  mock.value.emit('PASSWORD_RECOVERY', session('u1'))
  auth().getSession.mockResolvedValue({ data: { session: session('u1') }, error: null })
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

beforeEach(() => {
  window.sessionStorage.clear()
  vi.clearAllMocks()
  auth().getSession.mockResolvedValue({ data: { session: null }, error: null })
})

describe('tela de login', () => {
  it('tem o link "Esqueci minha senha" para /esqueci-senha', () => {
    renderAt('/entrar')
    fireEvent.click(screen.getByRole('link', { name: 'Esqueci minha senha' }))
    expect(screen.getByRole('heading', { name: 'Esqueci minha senha' })).toBeInTheDocument()
  })
})

describe('esqueci minha senha', () => {
  async function submitEmail(email: string) {
    const view = renderAt('/esqueci-senha')
    fill('E-mail', email)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }))
    const text = (await screen.findByRole('status')).textContent
    view.unmount()
    return text
  }

  it('mostra a mesma mensagem para e-mail cadastrado e não cadastrado', async () => {
    auth().resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: null })
    const existing = await submitEmail('tem@conta.com')
    auth().resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: authError('user_not_found', 'User not found') })
    const missing = await submitEmail('nao@tem.com')
    expect(existing).toBe(RESET_SENT_MESSAGE)
    expect(missing).toBe(existing)
  })

  it('valida o e-mail antes de chamar o Supabase', async () => {
    renderAt('/esqueci-senha')
    fill('E-mail', 'nao-e-email')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(auth().resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('explica o limite de envios', async () => {
    auth().resetPasswordForEmail.mockResolvedValueOnce({
      data: {},
      error: authError('over_email_send_rate_limit', 'email rate limit exceeded'),
    })
    renderAt('/esqueci-senha')
    fill('E-mail', 'a@b.co')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Aguarde alguns minutos/)
    expect(screen.queryByText(RESET_SENT_MESSAGE)).not.toBeInTheDocument()
  })
})

describe('redefinir senha', () => {
  it('sem sessão de recuperação, avisa que o link é inválido ou expirado e oferece pedir outro', async () => {
    renderAt('/redefinir-senha')
    expect(await screen.findByRole('heading', { name: 'Link inválido ou expirado' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Pedir outro link' }))
    expect(screen.getByRole('heading', { name: 'Esqueci minha senha' })).toBeInTheDocument()
  })

  it('uma sessão comum (sem PASSWORD_RECOVERY) não libera a troca', async () => {
    auth().getSession.mockResolvedValue({ data: { session: session('u1') }, error: null })
    renderAt('/redefinir-senha')
    expect(await screen.findByRole('heading', { name: 'Link inválido ou expirado' })).toBeInTheDocument()
  })

  it('não aceita senhas diferentes', async () => {
    openRecoveryLink()
    renderAt('/redefinir-senha')
    await screen.findByLabelText('Nova senha')
    fill('Nova senha', 'senha-nova-123')
    fill('Confirmar nova senha', 'senha-nova-124')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    expect(await screen.findByText('As senhas não são iguais.')).toBeInTheDocument()
    expect(auth().updateUser).not.toHaveBeenCalled()
  })

  it('aplica a mesma regra de tamanho do cadastro', async () => {
    openRecoveryLink()
    renderAt('/redefinir-senha')
    await screen.findByLabelText('Nova senha')
    fill('Nova senha', 'curta')
    fill('Confirmar nova senha', 'curta')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    expect(await screen.findByText('A senha precisa ter pelo menos 8 caracteres.')).toBeInTheDocument()
    expect(auth().updateUser).not.toHaveBeenCalled()
  })

  it.each([
    ['same_password', 'New password should be different from the old password.', /diferente da senha atual/],
    ['weak_password', 'Password is known to be weak and easy to guess', /senha é fraca/],
  ])('traduz o erro %s', async (code, message, expected) => {
    openRecoveryLink()
    auth().updateUser.mockResolvedValueOnce({ data: {}, error: authError(code, message) })
    renderAt('/redefinir-senha')
    await screen.findByLabelText('Nova senha')
    fill('Nova senha', 'senha-nova-123')
    fill('Confirmar nova senha', 'senha-nova-123')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(expected)
    expect(auth().signOut).not.toHaveBeenCalled()
  })

  it('com sucesso, grava a senha, encerra a sessão e leva ao login com aviso', async () => {
    openRecoveryLink()
    renderAt('/redefinir-senha')
    await screen.findByLabelText('Nova senha')
    fill('Nova senha', 'senha-nova-123')
    fill('Confirmar nova senha', 'senha-nova-123')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))

    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(PASSWORD_CHANGED_MESSAGE)
    expect(auth().updateUser).toHaveBeenCalledWith({ password: 'senha-nova-123' })
    await waitFor(() => expect(auth().signOut).toHaveBeenCalledTimes(1))
  })
})
