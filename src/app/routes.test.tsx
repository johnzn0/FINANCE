import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ value: { session: null as unknown, user: null as unknown, loading: false } }))
const recovery = vi.hoisted(() => ({ value: false }))

vi.mock('@/lib/supabase', async () => {
  const { createSupabaseAuthMock } = await import('@/test/supabaseAuthMock')
  return { supabase: createSupabaseAuthMock().supabase }
})
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/features/families/hooks', () => ({
  useMembership: () => ({ isPending: false, isError: false, data: { familyId: 'f1' }, refetch: () => Promise.resolve() }),
}))
vi.mock('@/features/auth/api', () => ({
  requestPasswordReset: vi.fn(),
  hasRecoverySession: () => Promise.resolve(recovery.value),
  updatePasswordAndSignOut: vi.fn(),
}))
vi.mock('@/features/dashboard/DashboardPage', () => ({ DashboardPage: () => <p>painel</p> }))
vi.mock('@/components/layout/AppShell', async () => {
  const { Outlet } = await import('react-router')
  return { AppShell: () => <Outlet /> }
})

const { AppRoutes } = await import('./routes')

function renderAt(path: string) {
  window.scrollTo = vi.fn()
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const loggedIn = { session: { user: { id: 'u1' } }, user: { id: 'u1' }, loading: false }

beforeEach(() => {
  auth.value = { session: null, user: null, loading: false }
  recovery.value = false
})

describe('rotas de recuperação de senha e os guardas', () => {
  it('/esqueci-senha abre sem login', () => {
    renderAt('/esqueci-senha')
    expect(screen.getByRole('heading', { name: 'Esqueci minha senha' })).toBeInTheDocument()
  })

  it('/redefinir-senha não é desviada para o painel pela sessão de recuperação', async () => {
    auth.value = loggedIn
    recovery.value = true
    renderAt('/redefinir-senha')
    expect(await screen.findByLabelText('Nova senha')).toBeInTheDocument()
    expect(screen.queryByText('painel')).not.toBeInTheDocument()
  })

  it('/redefinir-senha sem login mostra o aviso de link inválido (não manda para /entrar)', async () => {
    renderAt('/redefinir-senha')
    expect(await screen.findByRole('heading', { name: 'Link inválido ou expirado' })).toBeInTheDocument()
  })

  it('os guardas de sempre continuam: logado em /entrar vai para o painel', () => {
    auth.value = loggedIn
    renderAt('/entrar')
    expect(screen.getByText('painel')).toBeInTheDocument()
  })
})
