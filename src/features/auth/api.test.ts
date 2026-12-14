import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authError } from '@/test/supabaseAuthMock'

const mock = vi.hoisted(() => ({ value: null as unknown as ReturnType<typeof import('@/test/supabaseAuthMock').createSupabaseAuthMock> }))

vi.mock('@/lib/supabase', async () => {
  const { createSupabaseAuthMock } = await import('@/test/supabaseAuthMock')
  mock.value = createSupabaseAuthMock()
  return { supabase: mock.value.supabase }
})

const { hasRecoverySession, requestPasswordReset, updatePasswordAndSignOut } = await import('./api')
const auth = () => mock.value.supabase.auth
const session = (id: string) => ({ user: { id }, access_token: 't' })

beforeEach(() => {
  window.sessionStorage.clear()
  vi.clearAllMocks()
  auth().getSession.mockResolvedValue({ data: { session: null }, error: null })
})

describe('requestPasswordReset', () => {
  it('manda o link de volta para /redefinir-senha neste mesmo endereço', async () => {
    await requestPasswordReset('ana@exemplo.com')
    expect(auth().resetPasswordForEmail).toHaveBeenCalledWith('ana@exemplo.com', {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    })
  })

  it('resolve do mesmo jeito para e-mail cadastrado e não cadastrado', async () => {
    auth().resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: null })
    const existing = await requestPasswordReset('tem@conta.com')
    auth().resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: authError('user_not_found', 'User not found') })
    const missing = await requestPasswordReset('nao@tem.com')
    expect(existing).toBeUndefined()
    expect(missing).toBe(existing)
  })

  it('repassa o erro de limite de envios', async () => {
    const error = authError('over_email_send_rate_limit', 'email rate limit exceeded')
    auth().resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error })
    await expect(requestPasswordReset('a@b.co')).rejects.toBe(error)
  })
})

describe('hasRecoverySession', () => {
  it('é falso sem o evento PASSWORD_RECOVERY, mesmo com uma sessão comum', async () => {
    auth().getSession.mockResolvedValue({ data: { session: session('u1') }, error: null })
    expect(await hasRecoverySession()).toBe(false)
  })

  it('é verdadeiro depois do PASSWORD_RECOVERY do mesmo usuário', async () => {
    mock.value.emit('PASSWORD_RECOVERY', session('u1'))
    auth().getSession.mockResolvedValue({ data: { session: session('u1') }, error: null })
    expect(await hasRecoverySession()).toBe(true)
  })

  it('é falso se a sessão atual é de outro usuário ou se já saiu', async () => {
    mock.value.emit('PASSWORD_RECOVERY', session('u1'))
    auth().getSession.mockResolvedValue({ data: { session: session('u2') }, error: null })
    expect(await hasRecoverySession()).toBe(false)

    mock.value.emit('SIGNED_OUT', null)
    auth().getSession.mockResolvedValue({ data: { session: session('u1') }, error: null })
    expect(await hasRecoverySession()).toBe(false)
  })
})

describe('updatePasswordAndSignOut', () => {
  it('grava a senha e encerra a sessão de recuperação', async () => {
    mock.value.emit('PASSWORD_RECOVERY', session('u1'))
    await updatePasswordAndSignOut('nova-senha-123')
    expect(auth().updateUser).toHaveBeenCalledWith({ password: 'nova-senha-123' })
    expect(auth().signOut).toHaveBeenCalledTimes(1)
    auth().getSession.mockResolvedValue({ data: { session: session('u1') }, error: null })
    expect(await hasRecoverySession()).toBe(false)
  })

  it('não encerra a sessão se o Supabase recusar a senha', async () => {
    const error = authError('same_password', 'New password should be different from the old password.')
    auth().updateUser.mockResolvedValueOnce({ data: {}, error })
    await expect(updatePasswordAndSignOut('mesma-senha')).rejects.toBe(error)
    expect(auth().signOut).not.toHaveBeenCalled()
  })
})
