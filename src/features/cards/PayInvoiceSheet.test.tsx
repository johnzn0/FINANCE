import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Card, CardInvoice, Wallet } from '@/types/domain'
import { PayInvoiceSheet } from './PayInvoiceSheet'

const mutate = vi.fn()
const toast = vi.fn()
let wallets: Wallet[] = []

vi.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) =>
    open ? <div role="dialog" aria-label={title}>{children}</div> : null,
}))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => ({ data: wallets }) }))
vi.mock('./hooks', () => ({
  usePayInvoice: () => ({ mutate, reset: vi.fn(), isError: false, isPending: false, error: null }),
}))

const W1 = '11111111-1111-4111-8111-111111111111'
const W2 = '22222222-2222-4222-8222-222222222222'
const W_VOUCHER = '33333333-3333-4333-8333-333333333333'
const W_READONLY = '44444444-4444-4444-8444-444444444444'

const wallet = (id: string, name: string, over: Partial<Wallet> = {}): Wallet => ({
  id, familyId: 'f1', name, kind: 'bank_account', visibility: 'private', ownerId: 'u1', balanceCents: 100000, canWrite: true, ...over,
})

const card: Card = {
  id: 'c1', familyId: 'f1', name: 'Nubank', label: null, closingDay: 25, dueDay: 5, limitCents: null, visibility: 'private', ownerId: 'u1',
  defaultWalletId: W2, archived: false, accessLevel: 3,
  summary: { outstandingCents: 0, availableCents: null, openMonth: '2027-01', openClosingOn: '2026-12-25', openDueOn: '2027-01-05', openTotalCents: 0, nextDue: null },
}

const invoice: CardInvoice = {
  id: 'inv1', cardId: 'c1', month: '2026-12', closingOn: '2026-11-25', dueOn: '2026-12-05', totalCents: 30000, chargesCents: 30000,
  creditsCents: 0, paidCents: 10000, dueCents: 20000, status: 'partially_paid', isOverdue: false, installmentsCount: 3,
}

const open = () => render(<PayInvoiceSheet card={card} invoice={invoice} open onClose={vi.fn()} />)
const walletSelect = () => screen.getByLabelText('Pagar com a carteira') as HTMLSelectElement

beforeEach(() => {
  mutate.mockReset()
  toast.mockReset()
  wallets = [
    wallet(W1, 'Conta principal'),
    wallet(W2, 'Conta do cartão'),
    wallet(W_VOUCHER, 'Vale-alimentação', { kind: 'meal_voucher' }),
    wallet(W_READONLY, 'Só leitura', { canWrite: false }),
  ]
})

describe('PayInvoiceSheet', () => {
  it('nunca oferece vale-alimentação nem carteira só de leitura; começa na carteira padrão do cartão', () => {
    open()
    const names = Array.from(walletSelect().options).map((o) => o.textContent ?? '')
    expect(names.some((n) => n.includes('Vale-alimentação'))).toBe(false)
    expect(names.some((n) => n.includes('Só leitura'))).toBe(false)
    expect(names.at(-1)).toBe('Nenhuma (paguei fora do app)')
    expect(walletSelect().value).toBe(W2)
  })

  it('sugere o que falta pagar e pede confirmação antes de registrar', () => {
    open()
    expect((screen.getByLabelText('Valor do pagamento') as HTMLInputElement).value).toContain('200,00')
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(mutate).not.toHaveBeenCalled()
    expect(screen.getByText(/Não conta como despesa de novo/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    expect(mutate).toHaveBeenCalledTimes(1)
    expect(mutate.mock.calls[0]![0]).toMatchObject({ invoiceId: 'inv1', amountCents: 20000, walletId: W2, note: null })
    expect(mutate.mock.calls[0]![0].requestId).toBeTruthy()
  })

  it('pagamento parcial avisa quanto ainda falta', () => {
    open()
    fireEvent.change(screen.getByLabelText('Valor do pagamento'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText(/Ainda vão faltar R\$\s150,00/)).toBeInTheDocument()
  })

  it('não deixa pagar mais do que falta', () => {
    open()
    fireEvent.change(screen.getByLabelText('Valor do pagamento'), { target: { value: '250,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText(/Falta pagar R\$\s200,00 nesta fatura/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmar pagamento' })).not.toBeInTheDocument()
  })

  it('sem carteira: marca a fatura sem mexer em saldo', () => {
    open()
    fireEvent.change(walletSelect(), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText(/sem mexer em nenhum saldo/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ walletId: null })
  })
})
