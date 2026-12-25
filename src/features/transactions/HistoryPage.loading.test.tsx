import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HistoryPage } from './HistoryPage'

type Q = { data: unknown; isPending: boolean; isError: boolean; error: Error | null; isFetching: boolean; refetch: () => void }
const ok = (data: unknown): Q => ({ data, isPending: false, isError: false, error: null, isFetching: false, refetch: vi.fn() })
const loading = (): Q => ({ ...ok(undefined), isPending: true, isFetching: true })
const failed = (): Q => ({ ...ok(undefined), isError: true, error: new Error('Failed to fetch') })
let q: Record<'txs' | 'entries' | 'rest', Q>

vi.mock('./hooks', () => ({ useMonthTransactions: () => q.txs, useCategories: () => q.rest }))
vi.mock('./sheetContext', () => ({ useNewTransaction: () => vi.fn() }))
vi.mock('./EditTransactionSheet', () => ({ EditTransactionSheet: () => null }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => q.rest }))
vi.mock('@/features/cards/hooks', () => ({ useMonthCardEntries: () => q.entries, useUpcomingCardPurchases: () => q.rest, useCards: () => q.rest }))

const totalOf = (label: string) => screen.getByText(label, { selector: 'p' }).nextElementSibling?.textContent
const show = () => render(<MemoryRouter><HistoryPage /></MemoryRouter>)
beforeEach(() => { q = { txs: ok([]), entries: ok([]), rest: ok([]) } })

describe('Histórico sem dados ainda', () => {
  it('carregando: totais em "—", nunca R$ 0,00', () => {
    q = { txs: loading(), entries: loading(), rest: ok([]) }
    show()
    expect(totalOf('Receitas')).toBe('—')
    expect(totalOf('Despesas')).toBe('—')
  })

  it('tudo falhou: um aviso só, com "Tentar de novo", e totais em "—"', () => {
    q = { txs: failed(), entries: failed(), rest: failed() }
    show()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    expect(totalOf('Receitas')).toBe('—')
    expect(totalOf('Despesas')).toBe('—')
  })

  it('só o cartão falhou: receitas certas, despesas em "—" (o total sem o cartão estaria errado)', () => {
    q = { txs: ok([]), entries: failed(), rest: ok([]) }
    show()
    expect(totalOf('Receitas')).toMatch(/0,00/)
    expect(totalOf('Despesas')).toBe('—')
  })

  it('mês realmente vazio continua mostrando R$ 0,00', () => {
    show()
    expect(totalOf('Despesas')).toMatch(/0,00/)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
