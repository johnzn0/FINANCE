import { formatDateBR, formatDateShort, monthLabel, todayISO } from '@/lib/dates'
import type { Card, CardExpenseEntry, CardPermission, InvoiceStatus } from '@/types/domain'

export const statusLabel: Record<InvoiceStatus, string> = {
  open: 'Aberta',
  closed: 'Fechada',
  partially_paid: 'Parcialmente paga',
  paid: 'Paga',
  overdue: 'Vencida',
  credit: 'Saldo credor',
  empty: 'Sem valor',
}

/** Tom visual do status: atenção (vencida), ok (paga) ou neutro. */
export const statusTone = (s: InvoiceStatus, overdue = false): 'bad' | 'good' | 'neutral' =>
  s === 'overdue' || overdue ? 'bad' : s === 'paid' || s === 'credit' ? 'good' : 'neutral'

export const permissionLabel: Record<CardPermission, string> = {
  view: 'Só ver',
  edit: 'Pode lançar e pagar',
  manage: 'Gerencia',
}

export const canWrite = (c: Pick<Card, 'accessLevel'>) => c.accessLevel >= 2
export const canManage = (c: Pick<Card, 'accessLevel'>) => c.accessLevel >= 3

/** "fevereiro de 2027" → "Fatura de fevereiro de 2027". */
export const invoiceTitle = (month: string) => `Fatura de ${monthLabel(month)}`

/** Rótulo curto da parcela: "2/10", "à vista" ou "estorno". */
export const installmentText = (e: Pick<CardExpenseEntry, 'kind' | 'number' | 'count'>) =>
  e.kind === 'refund' ? 'Estorno' : e.count === 1 ? 'À vista' : `${e.number}/${e.count}`

/** Valor com sinal do ponto de vista da despesa: estorno reduz. */
export const signedExpense = (e: Pick<CardExpenseEntry, 'kind' | 'amountCents'>) => (e.kind === 'refund' ? -e.amountCents : e.amountCents)

export const cycleText = (c: Pick<Card, 'closingDay' | 'dueDay'>) => `Fecha dia ${c.closingDay} · vence dia ${c.dueDay}`

export const dueText = (dueOn: string) => `vence em ${formatDateBR(dueOn)}`

/** Mês da fatura aberta por extenso; resiste a um resumo ausente (não derruba a tela). */
export const openMonthText = (month: string) => (/^\d{4}-\d{2}$/.test(month) ? monthLabel(month) : 'atual')

/** Vencimento de uma fatura com valor em aberto: "Venceu em 05/12", "Vence hoje" ou "Vence em 05/01/2027". */
export function dueInfo(dueOn: string, today = todayISO()): { text: string; late: boolean } {
  if (dueOn === today) return { text: 'Vence hoje', late: false }
  const late = dueOn < today
  return { text: `${late ? 'Venceu' : 'Vence'} em ${formatDateShort(dueOn, today)}`, late }
}
