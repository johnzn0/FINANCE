import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Card, CardInvoice, CardPurchase } from '@/types/domain'
import { PurchaseSheet } from './PurchaseSheet'

const create = vi.fn()
const update = vi.fn()
const toast = vi.fn()
const previewCalls: unknown[] = []
let purchase: CardPurchase | null = null
let invoices: CardInvoice[] = []
const mutation = (mutate = vi.fn()) => ({ mutate, reset: vi.fn(), isError: false, isPending: false, error: null })

vi.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) =>
    open ? <div role="dialog" aria-label={title}>{children}</div> : null,
  SheetFooter: ({ children }: { children: ReactNode }) => <div data-testid="rodape">{children}</div>,
}))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }))
vi.mock('@/features/transactions/hooks', () => ({ useCategories: () => ({ data: [] }) }))
vi.mock('./hooks', () => ({
  useDebounced: <T,>(v: T) => v,
  // Prévia "do banco": parcelas iguais a partir de jan/2027 (o teste só confere que a tela mostra o que vem dele).
  usePurchasePreview: (input: { totalCents: number; installmentsCount: number } | null) => {
    previewCalls.push(input)
    if (!input) return { data: undefined, isError: false }
    const n = input.installmentsCount
    return {
      data: Array.from({ length: n }, (_, i) => ({
        number: i + 1, amountCents: Math.floor(input.totalCents / n), month: `2027-0${i + 1}`, closingOn: `2026-12-25`, dueOn: `2027-0${i + 1}-05`,
      })),
      isError: false,
    }
  },
  useCreatePurchase: () => mutation(create),
  useUpdatePurchase: () => mutation(update),
  useDeletePurchase: () => mutation(),
  useCancelPurchaseRemaining: () => mutation(),
  usePurchase: () => ({ data: purchase, isPending: false, isError: false }),
  usePurchaseEntries: () => ({ data: [{ invoiceId: 'inv1' }], isPending: false }),
  useCardInvoices: () => ({ data: invoices, isPending: false }),
}))

const card: Card = {
  id: 'c1', familyId: 'f1', name: 'Nubank', label: null, closingDay: 25, dueDay: 5, limitCents: null, visibility: 'private', ownerId: 'u1',
  defaultWalletId: null, archived: false, accessLevel: 3,
  summary: { outstandingCents: 0, availableCents: null, openMonth: '2027-01', openClosingOn: '2026-12-25', openDueOn: '2027-01-05', openTotalCents: 0, nextDue: null },
}

const invoice = (paidCents: number): CardInvoice => ({
  id: 'inv1', cardId: 'c1', month: '2027-01', closingOn: '2026-12-25', dueOn: '2027-01-05', totalCents: 30000, chargesCents: 30000,
  creditsCents: 0, paidCents, dueCents: 30000 - paidCents, status: 'closed', isOverdue: false, installmentsCount: 1,
})

beforeEach(() => {
  create.mockReset()
  update.mockReset()
  toast.mockReset()
  previewCalls.length = 0
  purchase = {
    id: 'p1', cardId: 'c1', kind: 'purchase', description: 'Geladeira', categoryId: null, purchasedOn: '2026-12-01', totalCents: 300000,
    installmentsCount: 3, firstInvoiceMonth: '2027-01', note: null, canceled: false,
  }
  invoices = [invoice(0)]
})

describe('PurchaseSheet: nova compra', () => {
  it('começa pela descrição, o primeiro campo de texto, com Registrar no rodapé fixo', () => {
    render(<PurchaseSheet card={card} open onClose={vi.fn()} />)
    expect(screen.getByLabelText('Descrição')).toHaveAttribute('data-autofocus')
    expect(screen.getByLabelText('Valor total da compra')).not.toHaveAttribute('data-autofocus')
    expect(screen.getByTestId('rodape')).toContainElement(screen.getByRole('button', { name: 'Registrar' }))
  })

  it('mostra as parcelas e os meses antes de salvar e envia a compra parcelada', () => {
    render(<PurchaseSheet card={card} open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'TV' } })
    fireEvent.change(screen.getByLabelText('Valor total da compra'), { target: { value: '1.200,00' } })
    fireEvent.change(screen.getByLabelText('Parcelas'), { target: { value: '3' } })
    expect(screen.getByText('Parcelas e faturas')).toBeInTheDocument()
    expect(screen.getAllByText(/^[1-3]\/3$/)).toHaveLength(3)
    expect(screen.getByText(/Nenhum saldo de carteira muda agora/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]![0]).toMatchObject({ cardId: 'c1', kind: 'purchase', description: 'TV', totalCents: 120000, installmentsCount: 3, firstInvoiceMonth: null })
    expect(create.mock.calls[0]![0].requestId).toBeTruthy()
  })

  it('sem valor não há prévia nem envio', () => {
    render(<PurchaseSheet card={card} open onClose={vi.fn()} />)
    expect(screen.getByText(/Preencha valor, parcelas e data/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'TV' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(create).not.toHaveBeenCalled()
  })

  it('estorno é sempre de uma vez (campo de parcelas some)', () => {
    render(<PurchaseSheet card={card} open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'refund' } })
    expect(screen.queryByLabelText('Parcelas')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Devolução' } })
    fireEvent.change(screen.getByLabelText('Valor do estorno'), { target: { value: '50,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(create.mock.calls[0]![0]).toMatchObject({ kind: 'refund', installmentsCount: 1, totalCents: 5000 })
  })
})

describe('PurchaseSheet: edição', () => {
  it('sem pagamento nas faturas: pode excluir', () => {
    render(<PurchaseSheet card={card} open purchaseId="p1" onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Excluir compra' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar parcelas restantes' })).not.toBeInTheDocument()
  })

  it('com parcela em fatura já paga: valor fica travado e só cancela as restantes', () => {
    invoices = [invoice(5000)]
    render(<PurchaseSheet card={card} open purchaseId="p1" onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Excluir compra' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar parcelas restantes' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Valor total da compra')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Geladeira nova' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(update.mock.calls[0]![0]).toMatchObject({ id: 'p1', description: 'Geladeira nova', totalCents: 300000, installmentsCount: 3 })
  })
})
