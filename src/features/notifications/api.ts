import { supabase } from '@/lib/supabase'
import type { AppNotification, DaysAhead, InvoiceStatus, NotificationKind, NotificationPreferences } from '@/types/domain'

/** Quantos avisos a central mostra, dos mais novos para os mais antigos. */
const LIMIT = 60

/** Pede ao banco os avisos que faltam (repetir não duplica) e lê a central. */
export async function fetchNotifications(): Promise<AppNotification[]> {
  const refreshed = await supabase.rpc('refresh_notifications')
  if (refreshed.error) throw refreshed.error
  const { data, error } = await supabase
    .from('notification_feed')
    .select('id, kind, notice_on, reference_on, is_unread, card_id, card_name, reference_month, due_cents, status')
    .order('notice_on', { ascending: false })
    .order('reference_on')
    .order('id')
    .limit(LIMIT)
  if (error) throw error
  return (data ?? []).map((n) => ({
    id: n.id as string,
    kind: n.kind as NotificationKind,
    noticeOn: n.notice_on as string,
    referenceOn: n.reference_on as string,
    unread: n.is_unread as boolean,
    cardId: n.card_id as string,
    cardName: n.card_name as string,
    month: (n.reference_month as string).slice(0, 7),
    dueCents: Number(n.due_cents),
    status: n.status as InvoiceStatus,
  }))
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('mark_notifications_read', { p_ids: ids })
  if (error) throw error
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  const { data, error } = await supabase.rpc('get_notification_preferences')
  if (error) throw error
  const row = data as { invoice_closing: boolean; invoice_due: boolean; invoice_due_days: DaysAhead; invoice_overdue: boolean }
  return { invoiceClosing: row.invoice_closing, invoiceDue: row.invoice_due, invoiceDueDays: row.invoice_due_days, invoiceOverdue: row.invoice_overdue }
}

export async function saveNotificationPreferences(p: NotificationPreferences): Promise<void> {
  const { error } = await supabase.rpc('save_notification_preferences', {
    p_invoice_closing: p.invoiceClosing, p_invoice_due: p.invoiceDue, p_invoice_due_days: p.invoiceDueDays, p_invoice_overdue: p.invoiceOverdue,
  })
  if (error) throw error
}
