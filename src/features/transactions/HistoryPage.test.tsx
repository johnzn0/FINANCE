import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardExpenseEntry, Category, Transaction } from '@/types/domain'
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
  tx({ id: 't1', kind: 'income', amountCents: 500000, description: 'Salário do mês', categoryId: 'k4' }),
  tx({ id: 't2', kind: 'expense', amountCents: 10000, description: 'Padaria', categoryId: 'k2' }),
  tx({ id: 't3', kind: 'card_payment', amountCents: 30000, description: 'Pagamento da fatura Nubank 12/2026' }),
  tx({ id: 't4', walletId: 'w2', kind: 'expense', amountCents: 700, description: 'Feira' }),
]
const entries = [
  entry({ id: 'e1', description: 'Geladeira', number: 2, count: 10, amountCents: 20000 }),
  entry({ id: 'e2', description: 'Devolução', kind: 'refund', amountCents: 5000 }),
  entry({ id: 'e3', cardId: 'c2', description: 'Livro', amountCents: 4000, categoryId: 'k1' }), // à vista, cartão da conta w2
  entry({ id: 'e4', cardId: 'c3', description: 'Sem dono', amountCents: 900, categoryId: 'k3' }), // cartão sem conta vinculada
]
let upcoming: CardExpenseEntry[] = []
const cat = (id: string, name: string, over: Partial<Category> = {}): Category => ({ id, name, kind: 'expense', icon: 'tag', color: 'slate', systemKey: null, createdBy: null, archived: false, ...over })
const categories = [cat('k1', 'Casa'), cat('k2', 'Mercado'), cat('k3', 'Antiga', { archived: true }), cat('k4', 'Salário', { kind: 'income' })]

vi.mock('./hooks', () => ({
  useMonthTransactions: () => ({ data: txs, isPending: false, isError: false }),
  useCategories: () => ({ data: categories }),
  useUpdateTransaction: () => ({}),
  useDeleteTransaction: () => ({}),
}))
vi.mock('./sheetContext', () => ({ useNewTransaction: () => vi.fn() }))
vi.mock('./EditTransactionSheet', () => ({ EditTransactionSheet: () => null }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => ({ data: [{ id: 'w1', name: 'Conta' }, { id: 'w2', name: 'Segunda conta' }, { id: 'w3', name: 'Vale' }] }) }))
vi.mock('@/features/cards/hooks', () => ({
  useMonthCardEntries: () => ({ data: entries, isPending: false, isError: false }),
  useUpcomingCardPurchases: () => ({ data: upcoming, isError: false }),
  useCards: () => ({
    data: [
      { id: 'c1', name: 'Nubank', defaultWalletId: 'w1', archived: false, accessLevel: 3 },
      { id: 'c2', name: 'Inter', defaultWalletId: 'w2', archived: false, accessLevel: 3 },
      { id: 'c3', name: 'Avulso', defaultWalletId: null, archived: false, accessLevel: 3 },
    ],
  }),
}))

const renderPage = () => render(<MemoryRouter><HistoryPage /></MemoryRouter>)
const totalOf = (label: string) => screen.getByText(label, { selector: 'p' }).nextElementSibling?.textContent

const byWallet = (id: string) => fireEvent.change(screen.getByLabelText('Filtrar por carteira'), { target: { value: id } })
const byKind = (kind: string) => fireEvent.change(screen.getByLabelText('Filtrar por tipo'), { target: { value: kind } })

describe('Histórico com cartão', () => {
  beforeEach(() => { upcoming = [] })

  it('parcela aparece como despesa com etiqueta, cartão e parcela; o pagamento da fatura não entra nas despesas', () => {
    renderPage()
    const row = screen.getByText('Geladeira').closest('a')!
    expect(row).toHaveAttribute('href', '/cartoes/c1/faturas/2026-12')
    expect(within(row).getByText('Cartão', { exact: true })).toBeInTheDocument()
    expect(row).toHaveTextContent(/Nubank · 2\/10 · Sem categoria/)
    expect(screen.getByText('Pagamento da fatura Nubank 12/2026')).toBeInTheDocument()
    expect(screen.getByText(/Pagamento de fatura · Conta/)).toBeInTheDocument()
    // 100,00 + 7,00 (carteiras) + 200,00 − 50,00 + 40,00 + 9,00 (cartões); os 300,00 do pagamento não contam
    expect(totalOf('Despesas')).toMatch(/306,00/)
    expect(totalOf('Receitas')).toMatch(/5\.000,00/)
  })

  it('cada conta mostra só as compras dos cartões vinculados a ela, e o pagamento não soma de novo', () => {
    renderPage()
    byWallet('w1')
    expect(screen.getByText('Geladeira')).toBeInTheDocument()
    expect(screen.getByText('Padaria')).toBeInTheDocument()
    expect(screen.getByText('Pagamento da fatura Nubank 12/2026')).toBeInTheDocument()
    expect(screen.queryByText('Livro')).not.toBeInTheDocument()
    expect(screen.queryByText('Sem dono')).not.toBeInTheDocument()
    expect(totalOf('Despesas')).toMatch(/250,00/)

    byWallet('w2')
    expect(screen.getByText('Livro')).toBeInTheDocument()
    expect(screen.getByText(/Inter · À vista/)).toBeInTheDocument()
    expect(screen.queryByText('Geladeira')).not.toBeInTheDocument()
    expect(totalOf('Despesas')).toMatch(/47,00/)

    byWallet('w3') // conta sem cartão vinculado
    expect(screen.queryByText('Geladeira')).not.toBeInTheDocument()
    expect(screen.queryByText('Livro')).not.toBeInTheDocument()
    expect(screen.queryByText('Sem dono')).not.toBeInTheDocument()
    expect(totalOf('Despesas')).toMatch(/R\$\s0,00/)
  })

  it('conta + filtro "Cartão" ou "Despesas" mantém as parcelas da conta', () => {
    renderPage()
    byWallet('w1')
    byKind('card')
    expect(screen.getByText('Geladeira')).toBeInTheDocument()
    expect(screen.queryByText('Padaria')).not.toBeInTheDocument()
    expect(totalOf('Despesas')).toMatch(/150,00/)
    byKind('expense')
    expect(screen.getByText('Geladeira')).toBeInTheDocument()
    expect(screen.getByText('Padaria')).toBeInTheDocument()
    byKind('income')
    expect(screen.queryByText('Geladeira')).not.toBeInTheDocument()
  })

  it('com filtro de conta, avisa que há cartão sem conta vinculada e leva até ele', () => {
    renderPage()
    expect(screen.queryByText(/sem conta vinculada/i)).not.toBeInTheDocument()
    byWallet('w1')
    expect(screen.getByText(/sem conta vinculada/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Vincular Avulso' })).toHaveAttribute('href', '/cartoes/c3')
  })

  it('avisa quantas compras do mês entram nas próximas faturas, respeitando a conta', () => {
    upcoming = [
      entry({ id: 'u1', purchaseId: 'p1', month: '2027-01', entryOn: '2027-01-05' }),
      entry({ id: 'u2', purchaseId: 'p2', cardId: 'c2', month: '2027-02', entryOn: '2027-02-05' }),
    ]
    renderPage()
    expect(screen.getByText('2 compras entram nas próximas faturas')).toBeInTheDocument()
    byWallet('w2')
    expect(screen.getByText('1 compra entra em uma próxima fatura')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver fevereiro de 2027' })).toBeInTheDocument()
    byWallet('w3')
    expect(screen.queryByText(/próxima/)).not.toBeInTheDocument()
  })

  it('filtro por categoria vale para lançamentos e cartão, inclusive arquivada e "Sem categoria"', () => {
    renderPage()
    const byCategory = (v: string) => fireEvent.change(screen.getByLabelText('Filtrar por categoria'), { target: { value: v } })
    byCategory('k1')
    expect(screen.getByText('Livro')).toBeInTheDocument()
    expect(screen.queryByText('Padaria')).not.toBeInTheDocument()
    expect(totalOf('Despesas')).toMatch(/40,00/)
    byCategory('k2')
    expect(screen.getByText('Padaria')).toBeInTheDocument()
    expect(screen.queryByText('Livro')).not.toBeInTheDocument()
    byCategory('k3')
    expect(screen.getByRole('option', { name: 'Antiga' }).closest('optgroup')).toHaveAttribute('label', 'Arquivadas')
    expect(screen.getByText('Sem dono')).toBeInTheDocument()
    byCategory('none')
    expect(screen.getByText('Geladeira')).toBeInTheDocument()
    expect(screen.getByText('Feira')).toBeInTheDocument()
    expect(screen.queryByText('Pagamento da fatura Nubank 12/2026')).not.toBeInTheDocument() // neutro não tem categoria
  })

  it('no celular os filtros ficam atrás de "Filtrar", que diz quantos estão ativos e se o painel está aberto', () => {
    renderPage()
    const button = screen.getByRole('button', { name: 'Filtrar' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById(button.getAttribute('aria-controls')!)).toContainElement(screen.getByLabelText('Filtrar por carteira'))
    byWallet('w1')
    byKind('card')
    expect(screen.getByRole('button', { name: /^Filtrar\s?, 2 ativos$/ })).toBeInTheDocument()
  })

  it('"Limpar filtros" aparece com filtro ativo mesmo havendo resultados, e volta tudo ao mês inteiro', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
    byWallet('w1')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(screen.getByLabelText('Filtrar por carteira')).toHaveValue('')
    expect(screen.getByText('Livro')).toBeInTheDocument()
  })
})
