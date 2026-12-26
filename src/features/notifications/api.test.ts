import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ log: [] as string[], rpc: {} as Record<string, { data?: unknown; error?: unknown }>, rows: [] as unknown[] }))
vi.mock('@/lib/supabase', () => {
  const builder = {
    select: () => builder, order: () => builder,
    limit: () => Promise.resolve({ data: calls.rows, error: null }),
  }
  return {
    supabase: {
      rpc: (name: string, args?: unknown) => { calls.log.push(args ? `${name} ${JSON.stringify(args)}` : name); return Promise.resolve({ data: null, error: null, ...calls.rpc[name] }) },
      from: (t: string) => { calls.log.push(`from ${t}`); return builder },
    },
  }
})
const { fetchNotificationPreferences, fetchNotifications, markNotificationsRead, saveNotificationPreferences } = await import('./api')

beforeEach(() => { calls.log = []; calls.rpc = {}; calls.rows = [] })

describe('api de avisos', () => {
  it('cria os avisos que faltam antes de ler a central', async () => {
    calls.rows = [{ id: 'n1', kind: 'invoice_overdue', notice_on: '2026-12-14', reference_on: '2026-12-13', is_unread: true, card_id: 'c1', card_name: 'Inter', reference_month: '2026-12-01', due_cents: '17888', status: 'overdue' }]
    expect(await fetchNotifications()).toEqual([{ id: 'n1', kind: 'invoice_overdue', noticeOn: '2026-12-14', referenceOn: '2026-12-13', unread: true, cardId: 'c1', cardName: 'Inter', month: '2026-12', dueCents: 17888, status: 'overdue' }])
    expect(calls.log).toEqual(['refresh_notifications', 'from notification_feed'])
  })
  it('falha ao atualizar não vira "nenhum aviso"', async () => {
    calls.rpc.refresh_notifications = { error: new Error('Failed to fetch') }
    await expect(fetchNotifications()).rejects.toThrow('Failed to fetch')
  })
  it('lê e grava preferências', async () => {
    calls.rpc.get_notification_preferences = { data: { invoice_closing: true, invoice_due: false, invoice_due_days: 5, invoice_overdue: true } }
    const prefs = await fetchNotificationPreferences()
    expect(prefs).toEqual({ invoiceClosing: true, invoiceDue: false, invoiceDueDays: 5, invoiceOverdue: true })
    await saveNotificationPreferences(prefs)
    await markNotificationsRead(['n1'])
    expect(calls.log.slice(1)).toEqual([
      'save_notification_preferences {"p_invoice_closing":true,"p_invoice_due":false,"p_invoice_due_days":5,"p_invoice_overdue":true}',
      'mark_notifications_read {"p_ids":["n1"]}',
    ])
  })
})
