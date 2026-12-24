import { monthBounds } from '@/lib/dates'
import { supabase } from '@/lib/supabase'
import type {
  Card, CardExpenseEntry, CardInvoice, CardMember, CardPayment, CardPermission, CardPurchase, CardPurchaseKind,
  InvoiceStatus, PreviewInstallment, WalletVisibility,
} from '@/types/domain'

const LEVEL: Record<CardPermission, 1 | 2 | 3> = { view: 1, edit: 2, manage: 3 }
/** "2027-02-01" → "2027-02". */
const toMonth = (date: unknown) => String(date).slice(0, 7)
/** "2027-02" → "2027-02-01" (o banco guarda o mês como o dia 1). */
export const monthToDate = (month: string) => `${month}-01`

/** Cartões que a RLS deixa ver (inclusive arquivados), com o resumo derivado no banco. */
export async function fetchCards(userId: string): Promise<Card[]> {
  const [cards, sums, mem] = await Promise.all([
    supabase
      .from('cards')
      .select('id, family_id, name, label, closing_day, due_day, limit_cents, visibility, owner_id, default_wallet_id, archived_at')
      .order('name'),
    supabase
      .from('card_summaries')
      .select('card_id, outstanding_cents, available_cents, open_month, open_closing_on, open_due_on, open_total_cents, next_due_month, next_due_on, next_due_cents, next_due_status'),
    supabase.from('card_members').select('card_id, permission').eq('user_id', userId),
  ])
  if (cards.error) throw cards.error
  if (sums.error) throw sums.error
  if (mem.error) throw mem.error

  const summaries = new Map((sums.data ?? []).map((s) => [s.card_id as string, s]))
  const levels = new Map((mem.data ?? []).map((m) => [m.card_id as string, LEVEL[m.permission as CardPermission]]))

  return (cards.data ?? []).map((c) => {
    const s = summaries.get(c.id as string)
    const owner = c.visibility === 'private' && c.owner_id === userId
    return {
      id: c.id as string,
      familyId: c.family_id as string,
      name: c.name as string,
      label: (c.label as string | null) ?? null,
      closingDay: Number(c.closing_day),
      dueDay: Number(c.due_day),
      limitCents: c.limit_cents == null ? null : Number(c.limit_cents),
      visibility: c.visibility as WalletVisibility,
      ownerId: (c.owner_id as string | null) ?? null,
      defaultWalletId: (c.default_wallet_id as string | null) ?? null,
      archived: c.archived_at != null,
      accessLevel: owner ? 3 : (levels.get(c.id as string) ?? 1),
      summary: {
        outstandingCents: Number(s?.outstanding_cents ?? 0),
        availableCents: s?.available_cents == null ? null : Number(s.available_cents),
        openMonth: toMonth(s?.open_month ?? ''),
        openClosingOn: String(s?.open_closing_on ?? ''),
        openDueOn: String(s?.open_due_on ?? ''),
        openTotalCents: Number(s?.open_total_cents ?? 0),
        nextDue: s?.next_due_on
          ? { month: toMonth(s.next_due_month), dueOn: String(s.next_due_on), dueCents: Number(s.next_due_cents), status: s.next_due_status as InvoiceStatus }
          : null,
      },
    }
  })
}

const invoiceColumns =
  'invoice_id, card_id, reference_month, closing_on, due_on, total_cents, charges_cents, credits_cents, paid_cents, due_cents, status, is_overdue, installments_count'

const toInvoice = (r: Record<string, unknown>): CardInvoice => ({
  id: r.invoice_id as string,
  cardId: r.card_id as string,
  month: toMonth(r.reference_month),
  closingOn: String(r.closing_on),
  dueOn: String(r.due_on),
  totalCents: Number(r.total_cents),
  chargesCents: Number(r.charges_cents),
  creditsCents: Number(r.credits_cents),
  paidCents: Number(r.paid_cents),
  dueCents: Number(r.due_cents),
  status: r.status as InvoiceStatus,
  isOverdue: Boolean(r.is_overdue),
  installmentsCount: Number(r.installments_count),
})

export async function fetchCardInvoices(cardId: string): Promise<CardInvoice[]> {
  const { data, error } = await supabase
    .from('card_invoice_summaries')
    .select(invoiceColumns)
    .eq('card_id', cardId)
    .order('reference_month', { ascending: false })
  if (error) throw error
  return (data ?? []).map(toInvoice)
}

const entryColumns =
  'entry_id, purchase_id, card_id, kind, description, category_id, purchased_on, note, installment_number, installments_count, amount_cents, invoice_id, reference_month, entry_on'

const toEntry = (r: Record<string, unknown>): CardExpenseEntry => ({
  id: r.entry_id as string,
  purchaseId: r.purchase_id as string,
  cardId: r.card_id as string,
  kind: r.kind as CardPurchaseKind,
  description: r.description as string,
  categoryId: (r.category_id as string | null) ?? null,
  purchasedOn: String(r.purchased_on),
  note: (r.note as string | null) ?? null,
  number: Number(r.installment_number),
  count: Number(r.installments_count),
  amountCents: Number(r.amount_cents),
  invoiceId: r.invoice_id as string,
  month: toMonth(r.reference_month),
  entryOn: String(r.entry_on),
})

export async function fetchInvoiceEntries(invoiceId: string): Promise<CardExpenseEntry[]> {
  const { data, error } = await supabase
    .from('card_expense_entries')
    .select(entryColumns)
    .eq('invoice_id', invoiceId)
    .order('purchased_on', { ascending: false })
    .range(0, 999)
  if (error) throw error
  return (data ?? []).map(toEntry)
}

/** Limite por mês igual ao dos lançamentos (MONTH_LIMIT); o Histórico avisa se passar. */
export const CARD_MONTH_LIMIT = 1000

/** Parcelas que contam como despesa no mês (datadas no vencimento da fatura). */
export async function fetchMonthCardEntries(month: string): Promise<CardExpenseEntry[]> {
  const { from, to } = monthBounds(month)
  const { data, error } = await supabase
    .from('card_expense_entries')
    .select(entryColumns)
    .gte('entry_on', from)
    .lt('entry_on', to)
    .order('entry_on', { ascending: false })
    .order('purchased_on', { ascending: false })
    .range(0, CARD_MONTH_LIMIT - 1)
  if (error) throw error
  return (data ?? []).map(toEntry)
}

/**
 * Compras feitas no mês cuja 1ª parcela só cai em fatura de meses seguintes (uma linha por compra).
 * Servem de aviso no Histórico; não entram nos totais do mês.
 */
export async function fetchUpcomingCardPurchases(month: string): Promise<CardExpenseEntry[]> {
  const { from, to } = monthBounds(month)
  const { data, error } = await supabase
    .from('card_expense_entries')
    .select(entryColumns)
    .eq('kind', 'purchase')
    .eq('installment_number', 1)
    .gte('purchased_on', from)
    .lt('purchased_on', to)
    .gte('entry_on', to)
    .order('entry_on')
    .range(0, CARD_MONTH_LIMIT - 1)
  if (error) throw error
  return (data ?? []).map(toEntry)
}

export async function fetchPurchase(id: string): Promise<CardPurchase | null> {
  const { data, error } = await supabase
    .from('card_purchases')
    .select('id, card_id, kind, description, category_id, purchased_on, total_cents, installments_count, first_invoice_month, note, canceled_at')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return {
    id: data.id as string,
    cardId: data.card_id as string,
    kind: data.kind as CardPurchaseKind,
    description: data.description as string,
    categoryId: (data.category_id as string | null) ?? null,
    purchasedOn: String(data.purchased_on),
    totalCents: Number(data.total_cents),
    installmentsCount: Number(data.installments_count),
    firstInvoiceMonth: toMonth(data.first_invoice_month),
    note: (data.note as string | null) ?? null,
    canceled: data.canceled_at != null,
  }
}

/** Parcelas atuais de uma compra (para saber se alguma está em fatura com pagamento). */
export async function fetchPurchaseEntries(purchaseId: string): Promise<CardExpenseEntry[]> {
  const { data, error } = await supabase
    .from('card_expense_entries')
    .select(entryColumns)
    .eq('purchase_id', purchaseId)
    .order('installment_number')
  if (error) throw error
  return (data ?? []).map(toEntry)
}

export async function fetchInvoicePayments(invoiceId: string): Promise<CardPayment[]> {
  const { data, error } = await supabase
    .from('card_invoice_payments')
    .select('id, invoice_id, wallet_id, amount_cents, paid_on, note')
    .eq('invoice_id', invoiceId)
    .order('paid_on', { ascending: false })
  if (error) throw error
  return (data ?? []).map((p) => ({
    id: p.id as string,
    invoiceId: p.invoice_id as string,
    walletId: (p.wallet_id as string | null) ?? null,
    amountCents: Number(p.amount_cents),
    paidOn: String(p.paid_on),
    note: (p.note as string | null) ?? null,
  }))
}

export async function fetchCardMembers(cardId: string): Promise<CardMember[]> {
  const { data, error } = await supabase.from('card_members').select('user_id, permission').eq('card_id', cardId)
  if (error) throw error
  return (data ?? []).map((m) => ({ userId: m.user_id as string, permission: m.permission as CardPermission }))
}

// Escritas (todas por RPC) ---------------------------------------------------------------------
export interface CardInput {
  name: string
  label: string | null
  closingDay: number
  dueDay: number
  limitCents: number | null
  defaultWalletId: string | null
}

export async function createCard(input: CardInput & { visibility: WalletVisibility; requestId: string }): Promise<string> {
  const { data, error } = await supabase.rpc('create_card', {
    p_name: input.name,
    p_closing_day: input.closingDay,
    p_due_day: input.dueDay,
    p_visibility: input.visibility,
    p_label: input.label,
    p_limit_cents: input.limitCents,
    p_default_wallet_id: input.defaultWalletId,
    p_client_request_id: input.requestId,
  })
  if (error) throw error
  return data as string
}

export async function updateCard(input: CardInput & { id: string }): Promise<void> {
  const { error } = await supabase.rpc('update_card', {
    p_id: input.id,
    p_name: input.name,
    p_closing_day: input.closingDay,
    p_due_day: input.dueDay,
    p_label: input.label,
    p_limit_cents: input.limitCents,
    p_default_wallet_id: input.defaultWalletId,
  })
  if (error) throw error
}

export async function archiveCard(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_card', { p_id: id })
  if (error) throw error
}

export async function setCardMember(cardId: string, userId: string, permission: CardPermission): Promise<void> {
  const { error } = await supabase.rpc('set_card_member', { p_card_id: cardId, p_user_id: userId, p_permission: permission })
  if (error) throw error
}

export async function removeCardMember(cardId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_card_member', { p_card_id: cardId, p_user_id: userId })
  if (error) throw error
}

export interface PreviewInput {
  cardId: string
  purchasedOn: string
  totalCents: number
  installmentsCount: number
  firstInvoiceMonth: string | null
  kind: CardPurchaseKind
}

/** Somente leitura: as parcelas e faturas que a compra geraria, calculadas pela mesma regra do banco. */
export async function previewPurchase(input: PreviewInput): Promise<PreviewInstallment[]> {
  const { data, error } = await supabase.rpc('preview_card_purchase', {
    p_card_id: input.cardId,
    p_purchased_on: input.purchasedOn,
    p_total_cents: input.totalCents,
    p_installments_count: input.installmentsCount,
    p_first_invoice_month: input.firstInvoiceMonth ? monthToDate(input.firstInvoiceMonth) : null,
    p_kind: input.kind,
  })
  if (error) throw error
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    number: Number(r.number),
    amountCents: Number(r.amount_cents),
    month: toMonth(r.reference_month),
    closingOn: String(r.closing_on),
    dueOn: String(r.due_on),
  }))
}

export interface PurchaseInput {
  description: string
  purchasedOn: string
  totalCents: number
  installmentsCount: number
  categoryId: string | null
  firstInvoiceMonth: string | null
  note: string | null
}

export async function createPurchase(input: PurchaseInput & { cardId: string; kind: CardPurchaseKind; requestId: string }): Promise<string> {
  const { data, error } = await supabase.rpc('create_card_purchase', {
    p_card_id: input.cardId,
    p_description: input.description,
    p_purchased_on: input.purchasedOn,
    p_total_cents: input.totalCents,
    p_installments_count: input.installmentsCount,
    p_category_id: input.categoryId,
    p_kind: input.kind,
    p_first_invoice_month: input.firstInvoiceMonth ? monthToDate(input.firstInvoiceMonth) : null,
    p_note: input.note,
    p_client_request_id: input.requestId,
  })
  if (error) throw error
  return data as string
}

export async function updatePurchase(input: PurchaseInput & { id: string }): Promise<void> {
  const { error } = await supabase.rpc('update_card_purchase', {
    p_id: input.id,
    p_description: input.description,
    p_purchased_on: input.purchasedOn,
    p_total_cents: input.totalCents,
    p_installments_count: input.installmentsCount,
    p_category_id: input.categoryId,
    p_first_invoice_month: input.firstInvoiceMonth ? monthToDate(input.firstInvoiceMonth) : null,
    p_note: input.note,
  })
  if (error) throw error
}

export async function deletePurchase(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_card_purchase', { p_id: id })
  if (error) throw error
}

export async function cancelPurchaseRemaining(id: string): Promise<number> {
  const { data, error } = await supabase.rpc('cancel_card_purchase_remaining', { p_id: id })
  if (error) throw error
  return Number(data)
}

export interface PaymentInput {
  invoiceId: string
  amountCents: number
  paidOn: string
  walletId: string | null
  note: string | null
  requestId: string
}

export async function payInvoice(input: PaymentInput): Promise<string> {
  const { data, error } = await supabase.rpc('pay_card_invoice', {
    p_invoice_id: input.invoiceId,
    p_amount_cents: input.amountCents,
    p_paid_on: input.paidOn,
    p_wallet_id: input.walletId,
    p_note: input.note,
    p_client_request_id: input.requestId,
  })
  if (error) throw error
  return data as string
}

export async function deletePayment(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_card_invoice_payment', { p_id: id })
  if (error) throw error
}
