import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { DashboardPage } from './DashboardPage'

vi.mock('@/features/transactions/sheetContext', () => ({ useNewTransaction: () => vi.fn() }))
vi.mock('@/features/account/hooks', () => ({ useProfile: () => ({ data: { displayName: 'Ana' } }) }))
vi.mock('@/features/wallets/hooks', () => ({
  useWallets: () => ({ data: [{ id: 'w1', name: 'Conta', kind: 'bank_account', visibility: 'private', balanceCents: 50000, canWrite: true }] }),
}))
vi.mock('@/features/transactions/hooks', () => ({
  useCategories: () => ({ data: [] }),
  useMonthTransactions: () => ({
    data: [
      { id: 't1', walletId: 'w1', kind: 'card_payment', amountCents: 20000, description: 'Pagamento da fatura', note: null, categoryId: null, occurredOn: '2026-12-11', transferGroupId: null, createdBy: 'u' },
      { id: 't2', walletId: 'w1', kind: 'expense', amountCents: 1000, description: 'Padaria', note: null, categoryId: null, occurredOn: '2026-12-01', transferGroupId: null, createdBy: 'u' },
    ],
  }),
}))
vi.mock('@/features/cards/hooks', () => ({
  useCards: () => ({ data: [] }),
  useUpcomingCardPurchases: () => ({ data: [] }),
  useMonthCardEntries: () => ({
    data: [{ id: 'e1', purchaseId: 'p', cardId: 'c1', kind: 'purchase', description: 'Geladeira', categoryId: null, purchasedOn: '2026-11-20', note: null, number: 2, count: 6, amountCents: 20000, invoiceId: 'i', month: '2026-12', entryOn: '2026-12-05' }],
  }),
}))

describe('visão geral', () => {
  it('"Últimas movimentações" inclui as parcelas do cartão, em ordem de data, sem contar o pagamento como despesa', () => {
    render(<MemoryRouter><DashboardPage /></MemoryRouter>)
    const list = screen.getByRole('list', { name: 'Últimas movimentações' })
    expect(within(list).getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Pagamento da fatura', 'Geladeira', 'Padaria'])
    expect(within(list).getByText('Cartão', { exact: true })).toBeInTheDocument()
    expect(within(list).getByText(/2\/6/)).toBeInTheDocument()
    expect(screen.getByText('Despesas', { selector: 'p' }).nextElementSibling?.textContent).toMatch(/210,00/)
  })
})
