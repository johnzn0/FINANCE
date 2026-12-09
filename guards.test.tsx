import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicOnly, RequireAuth, RequireFamily } from './guards'

const auth = vi.hoisted(() => ({ value: { session: null as unknown, loading: false } }))
const membership = vi.hoisted(() => ({ value: { isPending: false, isError: false, data: null as unknown, refetch: () => Promise.resolve() } }))

vi.mock('./AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('@/features/families/hooks', () => ({ useMembership: () => membership.value }))

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/entrar" element={<p>tela de login</p>} />
        <Route path="/boas-vindas" element={<p>tela de boas-vindas</p>} />
        <Route element={<PublicOnly />}>
          <Route path="/cadastro" element={<p>tela de cadastro</p>} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route element={<RequireFamily />}>
            <Route path="/" element={<p>painel</p>} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  auth.value = { session: null, loading: false }
  membership.value = { isPending: false, isError: false, data: null, refetch: () => Promise.resolve() }
})

describe('guardas de rota', () => {
  it('mostra carregamento enquanto a sessão é verificada (sem piscar a tela de login)', () => {
    auth.value = { session: null, loading: true }
    renderAt('/')
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByText('tela de login')).not.toBeInTheDocument()
  })

  it('manda quem não está logado para /entrar', () => {
    renderAt('/')
    expect(screen.getByText('tela de login')).toBeInTheDocument()
  })

  it('manda quem está logado mas sem núcleo para /boas-vindas', () => {
    auth.value = { session: { user: { id: 'u1' } }, loading: false }
    renderAt('/')
    expect(screen.getByText('tela de boas-vindas')).toBeInTheDocument()
  })

  it('libera o painel para quem tem sessão e núcleo', () => {
    auth.value = { session: { user: { id: 'u1' } }, loading: false }
    membership.value = { ...membership.value, data: { familyId: 'f1' } }
    renderAt('/')
    expect(screen.getByText('painel')).toBeInTheDocument()
  })

  it('mostra erro com botão de tentar de novo se o núcleo falhar ao carregar', () => {
    auth.value = { session: { user: { id: 'u1' } }, loading: false }
    membership.value = { ...membership.value, isError: true }
    renderAt('/')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('quem já está logado não vê a tela de cadastro', () => {
    auth.value = { session: { user: { id: 'u1' } }, loading: false }
    membership.value = { ...membership.value, data: { familyId: 'f1' } }
    renderAt('/cadastro')
    expect(screen.getByText('painel')).toBeInTheDocument()
  })
})
