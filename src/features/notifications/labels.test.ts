import { describe, expect, it } from 'vitest'
import type { AppNotification } from '@/types/domain'
import { badgeText, groupByDay, notificationDetail, notificationTitle } from './labels'

const make = (over: Partial<AppNotification>): AppNotification => ({
  id: 'n1', kind: 'invoice_due_today', noticeOn: '2026-12-10', referenceOn: '2026-12-10', unread: true,
  cardId: 'c1', cardName: 'Inter', month: '2026-12', dueCents: 17888, status: 'closed', ...over,
})
const title = (kind: AppNotification['kind'], noticeOn: string, referenceOn: string) => notificationTitle(make({ kind, noticeOn, referenceOn }))

describe('título: relativo ao dia em que o aviso surgiu', () => {
  it.each([
    ['invoice_closing', '2026-12-24', '2026-12-25', 'Fatura do Inter fecha amanhã'],
    ['invoice_due_soon', '2026-12-07', '2026-12-10', 'Fatura do Inter vence em 3 dias'],
    ['invoice_due_soon', '2026-12-09', '2026-12-10', 'Fatura do Inter vence amanhã'],
    ['invoice_due_today', '2026-12-10', '2026-12-10', 'Fatura do Inter vence hoje'],
    ['invoice_overdue', '2026-12-11', '2026-12-10', 'Fatura do Inter venceu ontem'],
    ['invoice_overdue', '2026-12-14', '2026-12-10', 'Fatura do Inter venceu há 4 dias'],
    ['invoice_overdue_week', '2026-12-17', '2026-12-10', 'Fatura do Inter está vencida há 7 dias'],
    ['invoice_due_soon', '2026-12-30', '2027-01-02', 'Fatura do Inter vence em 3 dias'],
  ] as const)('%s em %s', (kind, on, ref, expected) => expect(title(kind, on, ref)).toBe(expected))
})

describe('detalhe: a situação de agora, com a data', () => {
  const today = '2026-12-14'
  it('em aberto: valor e quando vence ou venceu', () => {
    expect(notificationDetail(make({}), today)).toBe('R$ 178,88 · venceu em 10/12')
    expect(notificationDetail(make({ referenceOn: '2026-12-14' }), today)).toBe('R$ 178,88 · vence hoje')
    expect(notificationDetail(make({ referenceOn: '2027-01-05' }), today)).toBe('R$ 178,88 · vence em 05/01/2027')
  })
  it('fechamento usa a data de fechamento', () => {
    const closing = (referenceOn: string) => notificationDetail(make({ kind: 'invoice_closing', referenceOn }), today)
    expect(closing('2026-12-15')).toBe('R$ 178,88 · fecha em 15/12')
    expect(closing('2026-12-14')).toBe('R$ 178,88 · fecha hoje')
    expect(closing('2026-12-10')).toBe('R$ 178,88 · fechou em 10/12')
  })
  it('sem nada em aberto, diz o motivo em vez de R$ 0,00', () => {
    expect(notificationDetail(make({ dueCents: 0, status: 'paid' }), today)).toBe('Paga')
    expect(notificationDetail(make({ dueCents: 0, status: 'empty' }), today)).toBe('Sem valor a pagar')
    expect(notificationDetail(make({ dueCents: 0, status: 'credit' }), today)).toBe('Sem valor a pagar')
  })
})

describe('apoio', () => {
  it('agrupa por dia, mantendo a ordem recebida', () => {
    const list = [make({ id: 'a', noticeOn: '2026-12-14' }), make({ id: 'b', noticeOn: '2026-12-11' }), make({ id: 'c', noticeOn: '2026-12-11' })]
    expect(groupByDay(list).map((g) => [g.day, g.items.map((i) => i.id)])).toEqual([['2026-12-14', ['a']], ['2026-12-11', ['b', 'c']]])
  })
  it('selo: número exato até 9, depois 9+', () => {
    expect([1, 9, 10, 60].map(badgeText)).toEqual(['1', '9', '9+', '9+'])
  })
})
