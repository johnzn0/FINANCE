import { fireEvent, render, screen, within } from '@testing-library/react'
import { CreditCard, TrendingUp, Wallet } from 'lucide-react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NavPicker } from '@/features/account/NavPicker'
import { NAV_SLOTS_KEY, resetNavSlotsCache } from '@/lib/navPrefs'
import { AppShell } from './AppShell'

// Cartões pode ser desligado no registro; o teste muda esta flag.
const flags = vi.hoisted(() => ({ cards: true }))
vi.mock('./destinations', () => {
  const list = () => [
    { to: '/carteiras', label: 'Carteiras', icon: Wallet, enabled: true },
    { to: '/investimentos', label: 'Investimentos', icon: TrendingUp, enabled: true },
    { to: '/cartoes', label: 'Cartões', icon: CreditCard, enabled: flags.cards },
  ]
  return {
    get DESTINATIONS() { return list() },
    enabledDestinations: (l?: ReturnType<typeof list>) => (l ?? list()).filter((d) => d.enabled),
  }
})
vi.mock('@/features/families/hooks', () => ({ useFamily: () => ({ familyId: 'f1', familyName: 'Família Souza' }) }))
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'ana@x.test' } }) }))
vi.mock('@/features/account/hooks', () => ({ useProfile: () => ({ data: { displayName: 'Ana' } }) }))
vi.mock('@/features/notifications/hooks', () => ({ useNotifications: () => ({ data: [] }) }))
vi.mock('@/features/transactions/TransactionSheet', () => ({ TransactionSheet: () => null }))

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="*" element={<NavPicker />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )

/** A barra inferior é o segundo <nav aria-label="Principal"> (o primeiro é a lateral do desktop). */
const bottomBar = () => screen.getAllByRole('navigation', { name: 'Principal' })[1]!
const barLabels = () => within(bottomBar()).getAllByRole('link').map((a) => a.textContent)
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Menu da conta' }))
const menuLabels = () => within(screen.getByRole('navigation', { name: 'Mais opções' })).getAllByRole('link').map((a) => a.textContent)

beforeEach(() => {
  localStorage.clear()
  resetNavSlotsCache()
  flags.cards = true
})

describe('barra inferior configurável', () => {
  it('padrão: Início, Histórico, Carteiras, Investimentos; Cartões fica no menu do avatar', () => {
    renderAt('/conta')
    expect(barLabels()).toEqual(['Início', 'Histórico', 'Carteiras', 'Investimentos'])
    openMenu()
    expect(menuLabels()).toEqual(['Cartões', 'Família', 'Conta'])
  })

  it('mostra os destinos escolhidos; o que saiu da barra vai para o menu', () => {
    localStorage.setItem(NAV_SLOTS_KEY, JSON.stringify(['/cartoes', '/carteiras']))
    renderAt('/conta')
    expect(barLabels()).toEqual(['Início', 'Histórico', 'Cartões', 'Carteiras'])
    openMenu()
    expect(menuLabels()).toEqual(['Investimentos', 'Família', 'Conta'])
  })

  it('a lateral do desktop continua com todos os destinos', () => {
    localStorage.setItem(NAV_SLOTS_KEY, JSON.stringify(['/cartoes', '/carteiras']))
    renderAt('/conta')
    const side = screen.getAllByRole('navigation', { name: 'Principal' })[0]!
    expect(within(side).getAllByRole('link').map((a) => a.textContent)).toEqual(['Início', 'Histórico', 'Carteiras', 'Investimentos', 'Cartões', 'Família', 'Conta'])
  })

  it('Cartões desabilitado: some da barra, do menu e das opções; valor gravado com Cartões cai no padrão', () => {
    flags.cards = false
    localStorage.setItem(NAV_SLOTS_KEY, JSON.stringify(['/cartoes', '/investimentos']))
    renderAt('/conta')
    expect(barLabels()).toEqual(['Início', 'Histórico', 'Carteiras', 'Investimentos'])
    expect(screen.queryByRole('option', { name: 'Cartões' })).not.toBeInTheDocument()
    openMenu()
    expect(menuLabels()).toEqual(['Família', 'Conta'])
  })

  it('rota ativa fora da barra: o avatar ganha o ponto indicador', () => {
    localStorage.setItem(NAV_SLOTS_KEY, JSON.stringify(['/carteiras', '/cartoes']))
    const { unmount } = renderAt('/investimentos')
    expect(screen.getByTestId('menu-here-dot')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Menu da conta' })).toHaveAccessibleDescription('A tela atual está neste menu.')
    unmount()
    renderAt('/carteiras')
    expect(screen.queryByTestId('menu-here-dot')).not.toBeInTheDocument()
  })
})

describe('NavPicker', () => {
  it('trocar a vaga grava no aparelho e atualiza a barra na hora', () => {
    renderAt('/conta')
    expect(screen.getByText('Vale só neste aparelho.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Segunda vaga'), { target: { value: '/cartoes' } })
    expect(barLabels()).toEqual(['Início', 'Histórico', 'Carteiras', 'Cartões'])
    expect(JSON.parse(localStorage.getItem(NAV_SLOTS_KEY)!)).toEqual(['/carteiras', '/cartoes'])
  })

  it('escolher o destino da outra vaga troca as duas', () => {
    renderAt('/conta')
    fireEvent.change(screen.getByLabelText('Primeira vaga'), { target: { value: '/investimentos' } })
    expect(screen.getByLabelText('Primeira vaga')).toHaveValue('/investimentos')
    expect(screen.getByLabelText('Segunda vaga')).toHaveValue('/carteiras')
    expect(barLabels()).toEqual(['Início', 'Histórico', 'Investimentos', 'Carteiras'])
  })
})
