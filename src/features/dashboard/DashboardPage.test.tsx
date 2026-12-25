import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardPage } from './DashboardPage'

type Q = { data: unknown; isPending: boolean; isError: boolean; error: Error | null; isFetching: boolean; refetch: () => void }
const ok = (data: unknown): Q => ({ data, isPending: false, isError: false, error: null, isFetching: false, refetch: vi.fn() })
const loading = (): Q => ({ ...ok(undefined), isPending: true, isFetching: true })
const failed = (): Q => ({ ...ok(undefined), isError: true, error: new Error('Failed to fetch') })
let q: Record<'wallets' | 'txs' | 'entries' | 'cards', Q>

vi.mock('@/features/transactions/sheetContext', () => ({ useNewTransaction: () => vi.fn() }))
vi.mock('@/features/account/hooks', () => ({ useProfile: () => ({ data: { displayName: 'Ana' } }) }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => q.wallets }))
vi.mock('@/features/transactions/hooks', () => ({ useCategories: () => ok([]), useMonthTransactions: () => q.txs }))
vi.mock('@/features/cards/hooks', () => ({ useCards: () => q.cards, useMonthCardEntries: () => q.entries }))

const card = (id: string, name: string, nextDue: unknown, archived = false) => ({
  id, name, archived, defaultWalletId: 'w1', accessLevel: 3, summary: { openMonth: '2027-01', openTotalCents: 0, nextDue },
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 12))
  q = {
    wallets: ok([
      { id: 'w1', name: 'Conta', kind: 'bank_account', visibility: 'private', balanceCents: 50000, canWrite: true },
      { id: 'w2', name: 'Vale', kind: 'meal_voucher', visibility: 'private', balanceCents: 20000, canWrite: true },
    ]),
    txs: ok([
      { id: 't1', walletId: 'w1', kind: 'card_payment', amountCents: 20000, description: 'Pagamento da fatura', note: null, categoryId: null, occurredOn: '2026-12-11', transferGroupId: null, createdBy: 'u' },
      { id: 't2', walletId: 'w1', kind: 'expense', amountCents: 1000, description: 'Padaria', note: null, categoryId: null, occurredOn: '2026-12-01', transferGroupId: null, createdBy: 'u' },
    ]),
    entries: ok([{ id: 'e1', purchaseId: 'p', cardId: 'c1', kind: 'purchase', description: 'Geladeira', categoryId: null, purchasedOn: '2026-11-20', note: null, number: 2, count: 6, amountCents: 20000, invoiceId: 'i', month: '2026-12', entryOn: '2026-12-05' }]),
    cards: ok([]),
  }
})
afterEach(() => vi.useRealTimers())

const show = () => render(<MemoryRouter><DashboardPage /></MemoryRouter>)
const under = (label: string) => screen.getByText(label, { selector: 'p, h1, h2' }).nextElementSibling?.textContent

describe('visão geral', () => {
  it('"Últimas movimentações" inclui as parcelas do cartão, em ordem de data, sem contar o pagamento como despesa', () => {
    show()
    const list = screen.getByRole('list', { name: 'Últimas movimentações' })
    expect(within(list).getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Pagamento da fatura', 'Geladeira', 'Padaria'])
    expect(within(list).getByText('Cartão', { exact: true })).toBeInTheDocument()
    expect(within(list).getByText(/2\/6/)).toBeInTheDocument()
    expect(under('Despesas')).toMatch(/210,00/)
  })

  it('o número grande tem título visível, e conta e vale continuam separados', () => {
    show()
    const title = screen.getByRole('heading', { level: 1, name: 'Saldo total' })
    expect(title).not.toHaveClass('sr-only')
    expect(under('Saldo total')).toMatch(/700,00/)
    expect(under('Conta e dinheiro')).toMatch(/500,00/)
    expect(under('Vale-alimentação')).toMatch(/200,00/)
  })
})

describe('faturas a pagar', () => {
  const bills = () => within(screen.getByRole('region', { name: 'Faturas a pagar' }))

  it('a vencida vem primeiro e diz "Venceu em"; a futura diz "Vence em"; cada uma abre a sua fatura', () => {
    q.cards = ok([
      card('c1', 'Nubank', { month: '2027-01', dueOn: '2027-01-05', dueCents: 7000, status: 'open' }),
      card('c2', 'Inter', { month: '2026-12', dueOn: '2026-12-10', dueCents: 30000, status: 'overdue' }),
      card('c3', 'Quitado', null),
      card('c4', 'Arquivado', null, true),
    ])
    show()
    const [first, second, ...rest] = bills().getAllByRole('listitem')
    expect(rest).toHaveLength(0)
    expect(first).toHaveTextContent(/Inter.*Venceu em 10\/12.*300,00/)
    expect(within(first!).getByRole('link')).toHaveAttribute('href', '/cartoes/c2/faturas/2026-12')
    expect(second).toHaveTextContent(/Nubank.*Vence em 05\/01\/2027.*70,00/)
  })

  it('paga em parte e já vencida também conta como vencida', () => {
    q.cards = ok([card('c1', 'Nubank', { month: '2026-12', dueOn: '2026-12-05', dueCents: 100, status: 'partially_paid' })])
    show()
    expect(bills().getByText(/Venceu em 05\/12/)).toBeInTheDocument()
  })

  it('no dia do vencimento ainda não venceu', () => {
    q.cards = ok([card('c1', 'Nubank', { month: '2026-12', dueOn: '2026-12-14', dueCents: 100, status: 'closed' })])
    show()
    expect(bills().getByText('Vence hoje')).toBeInTheDocument()
  })

  it('cartão arquivado com fatura em aberto continua aparecendo', () => {
    q.cards = ok([card('c4', 'Arquivado', { month: '2026-12', dueOn: '2026-12-05', dueCents: 100, status: 'overdue' }, true)])
    show()
    expect(bills().getByText('Arquivado')).toBeInTheDocument()
  })

  it('tudo pago e sem cartão têm textos próprios', () => {
    q.cards = ok([card('c3', 'Quitado', null)])
    const { unmount } = show()
    expect(bills().getByText('Nenhuma fatura a pagar.')).toBeInTheDocument()
    unmount()
    q.cards = ok([])
    show()
    expect(bills().getByText(/Nenhum cartão cadastrado/)).toBeInTheDocument()
  })
})

describe('visão geral sem dados ainda', () => {
  it('carregando: tudo em "—", nunca R$ 0,00', () => {
    q = { wallets: loading(), txs: loading(), entries: loading(), cards: loading() }
    const { container } = show()
    for (const label of ['Saldo total', 'Conta e dinheiro', 'Vale-alimentação', 'Receitas', 'Despesas']) expect(under(label)).toBe('—')
    expect(container.textContent).not.toMatch(/0,00/)
  })

  it('sem conexão: um aviso só com "Tentar de novo"', () => {
    q = { wallets: failed(), txs: failed(), entries: failed(), cards: failed() }
    show()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    expect(under('Despesas')).toBe('—')
  })

  it('só o cartão falhou: despesas em "—" em vez de um total menor que o real', () => {
    q.entries = failed()
    show()
    expect(under('Receitas')).toMatch(/0,00/)
    expect(under('Despesas')).toBe('—')
  })
})
