import { dueInfo } from '@/features/cards/labels'
import { daysBetween, formatDateShort, todayISO } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import type { AppNotification } from '@/types/domain'

/** Texto do aviso como ele era no dia em que surgiu ("vence amanhã" fica sob a data daquele dia). */
export function notificationTitle(n: Pick<AppNotification, 'kind' | 'cardName' | 'noticeOn' | 'referenceOn'>): string {
  const invoice = `Fatura do ${n.cardName}`
  const days = Math.abs(daysBetween(n.noticeOn, n.referenceOn))
  switch (n.kind) {
    case 'invoice_closing': return `${invoice} fecha amanhã`
    case 'invoice_due_soon': return `${invoice} vence ${days === 1 ? 'amanhã' : `em ${days} dias`}`
    case 'invoice_due_today': return `${invoice} vence hoje`
    case 'invoice_overdue': return `${invoice} venceu ${days === 1 ? 'ontem' : `há ${days} dias`}`
    case 'invoice_overdue_week': return `${invoice} está vencida há ${days} dias`
  }
}

/** Situação de agora: valor em aberto e a data, ou por que não há mais nada a pagar. */
export function notificationDetail(n: Pick<AppNotification, 'kind' | 'referenceOn' | 'dueCents' | 'status'>, today = todayISO()): string {
  if (n.dueCents <= 0) return n.status === 'paid' ? 'Paga' : 'Sem valor a pagar'
  return `${formatCents(n.dueCents)} · ${n.kind === 'invoice_closing' ? closingText(n.referenceOn, today) : dueInfo(n.referenceOn, today).text.toLowerCase()}`
}

const closingText = (on: string, today: string) =>
  on === today ? 'fecha hoje' : `${on < today ? 'fechou' : 'fecha'} em ${formatDateShort(on, today)}`

/** Aviso de fatura vencida que ainda tem valor em aberto. */
export const isLate = (n: Pick<AppNotification, 'kind' | 'dueCents'>) =>
  n.dueCents > 0 && (n.kind === 'invoice_overdue' || n.kind === 'invoice_overdue_week')

export function groupByDay(list: readonly AppNotification[]): { day: string; items: AppNotification[] }[] {
  const days = new Map<string, AppNotification[]>()
  for (const n of list) days.set(n.noticeOn, [...(days.get(n.noticeOn) ?? []), n])
  return [...days].map(([day, items]) => ({ day, items }))
}

export const badgeText = (count: number) => (count > 9 ? '9+' : String(count))
