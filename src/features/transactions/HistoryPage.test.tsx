import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { CardExpenseEntry, Transaction } from '@/types/domain'
import { HistoryPage } from './HistoryPage'

const tx = (over: Partial<Transaction>): Transaction => ({
  id: 't', walletId: 'w1', kind: 'expense', amountCents: 0, description: '', note: null, categoryId: null, occurredOn: '2026-12-10',
  transferGroupId: null, createdBy: 'u1', ...over,
})
const entry = (over: Partial<CardExpenseEntry>): CardExpenseEntry => ({
  id: 'e', purchaseId: 'p', cardId: 'c1', kind: 'purchase', description: '', categoryId: null, purchasedOn: '2026-11-20', note: null,
  number: 1, count: 1, amountCents: 0, invoiceId: 'inv', month: '2026-12', entryOn: '2026-12-05', ...over,
})

const txs = [
  tx({ id: 't1', kind: 'income', amountCents: 500000, description: 'Salário' }),
  tx({ id: 't2', kind: 'expense', amountCents: 10000, description: 'Padaria' }),
  tx({ id: 't3', kind: 'card_payment', amountCents: 30000, description: 'Pagamento da fatura Nubank 12/2026' }),
]
const entries = [
  entry({ id: 'e1', description: 'Geladeira', number: 2, count: 10, amountCents: 20000 }),
  entry({ id: 'e2', description: 'Devolução', kind: 'refund', amountCents: 5000 }),
]

vi.mock('./hooks', () => ({
  useMonthTransactions: () => ({ data: txs, isPending: false, isError: false }),
  useCategories: () => ({ data: [] }),
  useUpdateTransaction: () => ({}),
  useDeleteTransaction: () => ({}),
}))
vi.mock('./sheetContext', () => ({ useNewTransaction: () => vi.fn() }))
vi.mock('./EditTransactionSheet', () => ({ EditTransactionSheet: () => null }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => ({ data: [{ id: 'w1', name: 'Conta' }] }) }))
vi.mock('@/features/cards/hooks', () => ({
  useMonthCardEntries: () => ({ data: entries, isPending: false, isError: false }),
  useCards: () => ({ data: [{ id: 'c1', name: 'Nubank' }] }),
}))

const renderPage = () => render(<MemoryRouter><HistoryPage /></MemoryRouter>)
const totalOf = (label: string) => screen.getByText(label, { selector: 'p' }).nextElementSibling?.textContent

describe('Histórico com cartão', () => {
  it('parcela aparece como despesa "Cartão" e o pagamento da fatura não entra nas despesas', () => {
    renderPage()
    const row = screen.getByText('Geladeira').closest('a')!
    expect(row).toHaveAttribute('href', '/cartoes/c1/faturas/2026-12')
    expect(within(row).getByText(/Cartão · 2\/10 · Nubank/)).toBeInTheDocument()
    expect(screen.getByText('Pagamento da fatura Nubank 12/2026')).toBeInTheDocument()
    expect(screen.getByText(/Pagamento de fatura · Conta/)).toBeInTheDocument()
    // 100,00 (padaria) + 200,00 (parcela) − 50,00 (estorno); os 300,00 do pagamento não contam
    expect(totalOf('Despesas')).toMatch(/250,00/)
    expect(totalOf('Receitas')).toMatch(/5\.000,00/)
  })

  it('filtro "Cartão" mostra só parcelas; filtro de carteira esconde as parcelas', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('Filtrar por tipo'), { target: { value: 'card' } })
    expect(screen.getByText('Geladeira')).toBeInTheDocument()
    expect(screen.queryByText('Padaria')).not.toBeInTheDocument()
    expect(totalOf('Despesas')).toMatch(/150,00/)
    fireEvent.change(screen.getByLabelText('Filtrar por tipo'), { target: { value: 'all' } })
    fireEvent.change(screen.getByLabelText('Filtrar por carteira'), { target: { value: 'w1' } })
    expect(screen.queryByText('Geladeira')).not.toBeInTheDocument()
    expect(screen.getByText('Padaria')).toBeInTheDocument()
  })
})
