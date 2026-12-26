import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppNotification } from '@/types/domain'
import { NotificationsPage } from './NotificationsPage'

const markRead = vi.fn()
const query = { data: undefined as AppNotification[] | undefined, isPending: false, isError: false, error: null as Error | null, isFetching: false, refetch: vi.fn() }
let markError: Error | null = null
vi.mock('./hooks', () => ({
  useNotifications: () => query,
  useMarkNotificationsRead: () => ({ mutate: markRead, isError: markError !== null, error: markError }),
}))

const make = (over: Partial<AppNotification>): AppNotification => ({
  id: 'n1', kind: 'invoice_overdue', noticeOn: '2026-12-14', referenceOn: '2026-12-13', unread: true,
  cardId: 'c1', cardName: 'Inter', month: '2026-12', dueCents: 17888, status: 'overdue', ...over,
})
const ui = () => <MemoryRouter><NotificationsPage /></MemoryRouter>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 12))
  markRead.mockClear()
  markError = null
  Object.assign(query, { data: [], isPending: false, isError: false, error: null })
})
afterEach(() => vi.useRealTimers())

describe('Avisos', () => {
  it('agrupa por dia e cada aviso leva à fatura', () => {
    query.data = [make({}), make({ id: 'n2', kind: 'invoice_due_today', noticeOn: '2026-12-13', unread: false })]
    render(ui())
    const today = screen.getByRole('region', { name: 'Hoje' })
    expect(within(today).getByRole('link', { name: /Fatura do Inter venceu ontem/ })).toHaveAttribute('href', '/cartoes/c1/faturas/2026-12')
    expect(within(today).getByText('R$ 178,88 · venceu em 13/12')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Ontem' })).getByText('Fatura do Inter vence hoje')).toBeInTheDocument()
  })

  it('abrir a tela marca os novos como lidos, mas eles seguem destacados nesta visita', () => {
    query.data = [make({}), make({ id: 'n2', unread: false, noticeOn: '2026-12-10' })]
    const { rerender } = render(ui())
    expect(markRead).toHaveBeenCalledExactlyOnceWith(['n1'])
    expect(screen.getAllByText('Novo')).toHaveLength(1)
    query.data = query.data.map((n) => ({ ...n, unread: false }))
    rerender(ui())
    expect(screen.getAllByText('Novo')).toHaveLength(1)
    expect(markRead).toHaveBeenCalledTimes(1)
  })

  it('nada novo: não manda nada ao banco', () => {
    query.data = [make({ unread: false })]
    render(ui())
    expect(markRead).not.toHaveBeenCalled()
    expect(screen.queryByText('Novo')).not.toBeInTheDocument()
  })

  it('vazio explica o que aparece aqui', () => {
    render(ui())
    expect(screen.getByText(/Nenhum aviso por enquanto/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Configurar' })).toHaveAttribute('href', '/conta/notificacoes')
  })

  it('falha ao carregar mostra o erro com "Tentar de novo", nunca a tela vazia', () => {
    Object.assign(query, { data: undefined, isError: true, error: new Error('Failed to fetch') })
    render(ui())
    expect(screen.getByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum aviso/)).not.toBeInTheDocument()
  })

  it('falha ao marcar como lido aparece na tela', () => {
    query.data = [make({})]
    markError = new Error('Failed to fetch')
    render(ui())
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível marcar os avisos como lidos.')
  })
})
