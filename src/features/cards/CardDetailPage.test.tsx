import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Card, CardInvoice } from '@/types/domain'
import { CardDetailPage } from './CardDetailPage'

const card: Card = {
  id: 'c1', familyId: 'f1', name: 'Nubank', label: null, closingDay: 25, dueDay: 5, limitCents: null, visibility: 'private', ownerId: 'u1',
  defaultWalletId: 'w1', archived: false, accessLevel: 3,
  summary: {
    outstandingCents: 50000, availableCents: null, openMonth: '2027-01', openClosingOn: '2026-12-25', openDueOn: '2027-01-05', openTotalCents: 20000,
    nextDue: { month: '2026-12', dueOn: '2026-12-05', dueCents: 30000, status: 'overdue' },
  },
}
const invoice = (month: string, status: CardInvoice['status']): CardInvoice => ({
  id: month, cardId: 'c1', month, closingOn: `${month}-01`, dueOn: `${month}-05`, totalCents: 1000, chargesCents: 1000, creditsCents: 0,
  paidCents: 0, dueCents: 1000, status, isOverdue: status === 'overdue', installmentsCount: 1,
})

vi.mock('./hooks', () => ({
  useCards: () => ({ data: [card], isPending: false, isError: false }),
  useCardInvoices: () => ({ data: [invoice('2027-02', 'open'), invoice('2027-01', 'open'), invoice('2026-12', 'overdue')], isPending: false, isError: false }),
  useArchiveCard: () => ({ isError: false, isPending: false }),
}))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('./CardForm', () => ({ CardForm: () => null }))
vi.mock('./CardParticipantsSheet', () => ({ CardParticipantsSheet: () => null }))
vi.mock('./PurchaseSheet', () => ({ PurchaseSheet: () => null }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 12))
  render(<MemoryRouter initialEntries={['/cartoes/c1']}><Routes><Route path="/cartoes/:id" element={<CardDetailPage />} /></Routes></MemoryRouter>)
})
afterEach(() => vi.useRealTimers())

describe('detalhe do cartão', () => {
  it('fatura vencida: "Venceu em 05/12" e o valor à parte, para não quebrar no meio', () => {
    const term = screen.getByText('Venceu em 05/12')
    expect(term.nextElementSibling?.textContent).toMatch(/^R\$\s300,00$/)
    expect(screen.queryByText('Próximo vencimento')).not.toBeInTheDocument()
  })

  it('só a fatura que recebe compras hoje é "Aberta"; as seguintes são "Futura"', () => {
    const statusOf = (month: string) => screen.getByRole('link', { name: new RegExp(month) }).textContent
    expect(statusOf('janeiro de 2027')).toMatch(/Aberta/)
    expect(statusOf('fevereiro de 2027')).toMatch(/Futura/)
    expect(statusOf('dezembro de 2026')).toMatch(/Vencida/)
  })
})
