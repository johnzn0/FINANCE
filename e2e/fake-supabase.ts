/**
 * Supabase falso para os testes de ponta a ponta. Intercepta, no navegador, as chamadas que o app faz
 * para a API (PostgREST e Auth) e responde a partir de um estado em memória.
 *
 * O que isto testa: a interface de verdade (Vite + React + supabase-js), as requisições que ela manda
 * e como mostra as respostas. O que NÃO testa: RLS, RPCs e views reais — isso está nos testes do banco
 * (supabase/tests, Postgres real via PGlite). As "views" abaixo imitam as do banco só no necessário
 * para as telas; as RPCs não cobertas respondem com erro, para o teste falhar em vez de passar calado.
 */
import type { Page, Route } from '@playwright/test'

export const SUPABASE_URL = 'http://supabase.e2e.test'
export const TODAY = '2026-12-14'

export const ids = {
  user: '00000000-0000-4000-8000-000000000001',
  family: '00000000-0000-4000-8000-0000000000f1',
  conta: '00000000-0000-4000-8000-00000000a001',
  vale: '00000000-0000-4000-8000-00000000a002',
  catMercado: '00000000-0000-4000-8000-00000000c001',
  catCasa: '00000000-0000-4000-8000-00000000c002',
  catSalario: '00000000-0000-4000-8000-00000000c003',
  card: '00000000-0000-4000-8000-0000000000d1',
  invDec: '00000000-0000-4000-8000-0000000000e1',
  invJan: '00000000-0000-4000-8000-0000000000e2',
}

type Row = Record<string, unknown>
let seq = 0
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`

const pad = (n: number) => String(n).padStart(2, '0')
const addMonths = (month: string, delta: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}
const lastDay = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
const clampDay = (month: string, day: number) => `${month}-${pad(Math.min(day, lastDay(month)))}`

/** Mesmas regras do banco (C1/C2): fatura = mês do vencimento; comprar no dia do fechamento vai para a próxima. */
function cycle(card: Row, month: string) {
  const closingDay = Number(card.closing_day)
  const dueDay = Number(card.due_day)
  const closingMonth = dueDay > closingDay ? month : addMonths(month, -1)
  return { closing_on: clampDay(closingMonth, closingDay), due_on: clampDay(month, dueDay) }
}
function firstInvoiceMonth(card: Row, purchasedOn: string) {
  let month = purchasedOn.slice(0, 7)
  for (let i = 0; i < 3; i++) {
    if (purchasedOn < cycle(card, month).closing_on) return month
    month = addMonths(month, 1)
  }
  return month
}
function split(total: number, n: number) {
  const base = Math.floor(total / n)
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + (total - base * n) : base))
}

export interface FakeState {
  profiles: Row[]
  family_members: Row[]
  wallets: Row[]
  wallet_members: Row[]
  categories: Row[]
  transactions: Row[]
  cards: Row[]
  card_members: Row[]
  card_invoices: Row[]
  card_purchases: Row[]
  card_installments: Row[]
  card_invoice_payments: Row[]
  investments: Row[]
  investment_positions: Row[]
  notifications: Row[]
  notification_preferences: Row
  rpcCalls: Array<{ name: string; args: Row }>
}

export function seed(opts: { withCard?: boolean; visual?: boolean } = {}): FakeState {
  seq = 100
  const s: FakeState = {
    profiles: [{ id: ids.user, display_name: 'Ana Souza' }],
    family_members: [
      { user_id: ids.user, family_id: ids.family, role: 'admin', can_create_shared_wallets: true, joined_at: '2026-01-01T00:00:00Z', families: { name: 'Família Souza' }, profiles: { display_name: 'Ana Souza' } },
    ],
    wallets: [
      { id: ids.conta, family_id: ids.family, name: 'Conta corrente', kind: 'bank_account', visibility: 'private', owner_id: ids.user, archived_at: null, created_at: '2026-01-01T00:00:00Z' },
      { id: ids.vale, family_id: ids.family, name: 'Vale-alimentação', kind: 'meal_voucher', visibility: 'private', owner_id: ids.user, archived_at: null, created_at: '2026-01-02T00:00:00Z' },
    ],
    wallet_members: [],
    categories: [
      { id: ids.catCasa, name: 'Casa', kind: 'expense', icon: 'house', color: 'indigo', system_key: null, created_by: ids.user, archived_at: null },
      { id: ids.catMercado, name: 'Mercado', kind: 'expense', icon: 'shopping-cart', color: 'amber', system_key: 'expense.mercado', created_by: null, archived_at: null },
      { id: ids.catSalario, name: 'Salário', kind: 'income', icon: 'briefcase', color: 'blue', system_key: 'income.salario', created_by: null, archived_at: null },
    ],
    transactions: [
      { id: uuid(), wallet_id: ids.conta, kind: 'income', amount_cents: 800000, description: 'Salário', note: null, category_id: ids.catSalario, occurred_on: '2026-12-01', transfer_group_id: null, created_by: ids.user, created_at: '2026-12-01T12:00:00Z' },
      { id: uuid(), wallet_id: ids.conta, kind: 'expense', amount_cents: 12000, description: 'Padaria', note: null, category_id: ids.catMercado, occurred_on: '2026-12-10', transfer_group_id: null, created_by: ids.user, created_at: '2026-12-10T12:00:00Z' },
      { id: uuid(), wallet_id: ids.vale, kind: 'income', amount_cents: 100000, description: 'Crédito do vale', note: null, category_id: null, occurred_on: '2026-12-01', transfer_group_id: null, created_by: ids.user, created_at: '2026-12-01T12:00:00Z' },
    ],
    cards: [],
    card_members: [],
    card_invoices: [],
    card_purchases: [],
    card_installments: [],
    card_invoice_payments: [],
    investments: [],
    investment_positions: [],
    notifications: [],
    notification_preferences: { user_id: ids.user, invoice_closing: true, invoice_due: true, invoice_due_days: 3, invoice_overdue: true },
    rpcCalls: [],
  }
  if (opts.withCard) {
    const card = { id: ids.card, family_id: ids.family, name: 'Nubank', label: 'Roxinho', closing_day: 25, due_day: 5, limit_cents: 500000, visibility: 'private', owner_id: ids.user, default_wallet_id: ids.conta, archived_at: null }
    s.cards.push(card)
    s.card_invoices.push({ id: ids.invDec, card_id: ids.card, reference_month: '2026-12-01', ...cycle(card, '2026-12') })
    s.card_invoices.push({ id: ids.invJan, card_id: ids.card, reference_month: '2027-01-01', ...cycle(card, '2027-01') })
    addPurchase(s, card, { description: 'Farmácia', purchased_on: '2026-11-10', total_cents: 30000, installments_count: 1, category_id: ids.catCasa, kind: 'purchase' })
    addPurchase(s, card, { description: 'Geladeira', purchased_on: '2026-11-30', total_cents: 200000, installments_count: 10, category_id: ids.catCasa, kind: 'purchase' })
  }
  if (opts.visual) {
    // Conferência visual: observações, um saldo negativo, uma transferência e um investimento.
    s.transactions[1]!.note = 'Pão e café para a semana inteira, dividido com a Bia (ela me paga no sábado).'
    s.wallets.push({ id: '00000000-0000-4000-8000-00000000a003', family_id: ids.family, name: 'Dinheiro', kind: 'cash', visibility: 'private', owner_id: ids.user, archived_at: null, created_at: '2026-01-03T00:00:00Z' })
    s.transactions.push(
      { id: uuid(), wallet_id: '00000000-0000-4000-8000-00000000a003', kind: 'expense', amount_cents: 4500, description: 'Feira', note: 'Faltou troco', category_id: ids.catMercado, occurred_on: '2026-12-12', transfer_group_id: null, created_by: ids.user, created_at: '2026-12-12T12:00:00Z' },
      { id: uuid(), wallet_id: ids.conta, kind: 'investment_out', amount_cents: 50000, description: 'Aporte no Tesouro Selic', note: null, category_id: null, occurred_on: '2026-12-05', transfer_group_id: null, created_by: ids.user, created_at: '2026-12-05T12:00:00Z' },
    )
    const inv = '00000000-0000-4000-8000-0000000000b1'
    s.investments.push({ id: inv, family_id: ids.family, name: 'Tesouro Selic 2029', ticker: null, category: 'treasury', institution: 'Tesouro Direto', visibility: 'private', owner_id: ids.user, holder_id: ids.user, valuation_mode: 'total_value', contracted_rate_pct: null, index_kind: null, maturity_on: '2029-03-01', notes: null, archived_at: null })
    s.investment_positions.push({ investment_id: inv, quantity: '0', cost_basis_cents: 50000, capital_in_cents: 50000, capital_out_cents: 0, amortization_cents: 0, realized_result_cents: 0, income_received_cents: 0, movements_count: 1, avg_price_cents: null, valuation_as_of: '2026-12-10', market_value_cents: 50420 })
  }
  return s
}

function ensureInvoice(s: FakeState, card: Row, month: string) {
  const ref = `${month}-01`
  let inv = s.card_invoices.find((i) => i.card_id === card.id && i.reference_month === ref)
  if (!inv) {
    inv = { id: uuid(), card_id: card.id, reference_month: ref, ...cycle(card, month) }
    s.card_invoices.push(inv)
  }
  return inv
}

function addPurchase(s: FakeState, card: Row, p: Row) {
  const id = uuid()
  const first = (p.first_invoice_month as string | null)?.slice(0, 7) ?? firstInvoiceMonth(card, p.purchased_on as string)
  const n = Number(p.installments_count)
  s.card_purchases.push({ id, card_id: card.id, note: null, canceled_at: null, ...p, first_invoice_month: `${first}-01` })
  split(Number(p.total_cents), n).forEach((amount, i) => {
    const inv = ensureInvoice(s, card, addMonths(first, i))
    s.card_installments.push({ id: uuid(), purchase_id: id, card_id: card.id, invoice_id: inv.id, number: i + 1, amount_cents: amount })
  })
  return id
}

// "Views" ------------------------------------------------------------------------------------------
function invoiceSummaries(s: FakeState): Row[] {
  return s.card_invoices.map((inv) => {
    const inst = s.card_installments.filter((i) => i.invoice_id === inv.id)
    const kindOf = (i: Row) => s.card_purchases.find((p) => p.id === i.purchase_id)?.kind
    const charges = inst.filter((i) => kindOf(i) === 'purchase').reduce((a, i) => a + Number(i.amount_cents), 0)
    const credits = inst.filter((i) => kindOf(i) === 'refund').reduce((a, i) => a + Number(i.amount_cents), 0)
    const total = charges - credits
    const paid = s.card_invoice_payments.filter((p) => p.invoice_id === inv.id).reduce((a, p) => a + Number(p.amount_cents), 0)
    const due = Math.max(total - paid, 0)
    const status =
      total < 0 ? 'credit' : total === 0 ? 'empty' : paid >= total ? 'paid' : TODAY < (inv.closing_on as string) ? 'open'
        : paid > 0 ? 'partially_paid' : TODAY <= (inv.due_on as string) ? 'closed' : 'overdue'
    const card = s.cards.find((c) => c.id === inv.card_id)!
    return {
      invoice_id: inv.id, card_id: inv.card_id, family_id: card.family_id, reference_month: inv.reference_month, closing_on: inv.closing_on,
      due_on: inv.due_on, total_cents: total, charges_cents: charges, credits_cents: credits, paid_cents: paid, due_cents: due, status,
      is_overdue: due > 0 && TODAY > (inv.due_on as string), installments_count: inst.length,
    }
  })
}

function cardSummaries(s: FakeState): Row[] {
  const invs = invoiceSummaries(s)
  return s.cards.map((c) => {
    const mine = invs.filter((i) => i.card_id === c.id)
    let openMonth = TODAY.slice(0, 7)
    while (cycle(c, openMonth).closing_on <= TODAY) openMonth = addMonths(openMonth, 1)
    const open = mine.find((i) => i.reference_month === `${openMonth}-01`)
    const next = mine.filter((i) => Number(i.due_cents) > 0).sort((a, b) => String(a.due_on).localeCompare(String(b.due_on)))[0]
    const outstanding = mine.reduce((a, i) => a + Number(i.due_cents), 0)
    return {
      card_id: c.id, limit_cents: c.limit_cents, outstanding_cents: outstanding,
      available_cents: c.limit_cents == null ? null : Number(c.limit_cents) - outstanding,
      open_month: `${openMonth}-01`, ...Object.fromEntries(Object.entries(cycle(c, openMonth)).map(([k, v]) => [`open_${k}`, v])),
      open_total_cents: open?.total_cents ?? 0, open_invoice_id: open?.invoice_id ?? null,
      next_due_invoice_id: next?.invoice_id ?? null, next_due_month: next?.reference_month ?? null, next_due_on: next?.due_on ?? null,
      next_due_cents: next?.due_cents ?? null, next_due_status: next?.status ?? null,
    }
  })
}

function expenseEntries(s: FakeState): Row[] {
  return s.card_installments.map((i) => {
    const p = s.card_purchases.find((x) => x.id === i.purchase_id)!
    const inv = s.card_invoices.find((x) => x.id === i.invoice_id)!
    return {
      entry_id: i.id, purchase_id: p.id, card_id: p.card_id, family_id: ids.family, kind: p.kind, description: p.description,
      category_id: p.category_id ?? null, purchased_on: p.purchased_on, note: p.note ?? null, installment_number: i.number,
      installments_count: p.installments_count, amount_cents: i.amount_cents, invoice_id: inv.id, reference_month: inv.reference_month,
      entry_on: inv.due_on,
    }
  })
}

const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** Mesmas faixas de refresh_notifications (migração 18). */
function refreshNotifications(s: FakeState) {
  const p = s.notification_preferences
  for (const i of invoiceSummaries(s)) {
    if (!(Number(i.due_cents) > 0)) continue
    const closing = i.closing_on as string
    const due = i.due_on as string
    const within = (from: number, to: number) => TODAY >= plusDays(due, from) && TODAY <= plusDays(due, to)
    const found: Array<[string, string, boolean]> = [
      ['invoice_closing', closing, Boolean(p.invoice_closing) && TODAY === plusDays(closing, -1)],
      ['invoice_due_soon', due, Boolean(p.invoice_due) && TODAY >= closing && within(-Number(p.invoice_due_days), -1)],
      ['invoice_due_today', due, Boolean(p.invoice_due) && TODAY === due],
      ['invoice_overdue', due, Boolean(p.invoice_overdue) && within(1, 6)],
      ['invoice_overdue_week', due, Boolean(p.invoice_overdue) && within(7, 30)],
    ]
    for (const [kind, reference_on, applies] of found) {
      if (!applies || s.notifications.some((n) => n.invoice_id === i.invoice_id && n.kind === kind && n.reference_on === reference_on)) continue
      s.notifications.push({ id: uuid(), kind, invoice_id: i.invoice_id, reference_on, notice_on: TODAY, read_at: null })
    }
  }
}

function notificationFeed(s: FakeState): Row[] {
  const invoices = invoiceSummaries(s)
  return s.notifications.flatMap((n) => {
    const i = invoices.find((x) => x.invoice_id === n.invoice_id)
    if (!i || n.reference_on !== (n.kind === 'invoice_closing' ? i.closing_on : i.due_on)) return []
    const card = s.cards.find((c) => c.id === i.card_id)!
    return [{ ...n, is_unread: n.read_at == null && Number(i.due_cents) > 0, card_id: card.id, card_name: card.name, reference_month: i.reference_month, due_cents: i.due_cents, status: i.status }]
  })
}

function walletBalances(s: FakeState): Row[] {
  return s.wallets.map((w) => ({
    wallet_id: w.id,
    balance_cents: s.transactions
      .filter((t) => t.wallet_id === w.id)
      .reduce((a, t) => a + (['income', 'transfer_in', 'investment_in'].includes(t.kind as string) ? 1 : -1) * Number(t.amount_cents), 0),
  }))
}

function table(s: FakeState, name: string): Row[] | null {
  switch (name) {
    case 'card_invoice_summaries': return invoiceSummaries(s)
    case 'card_summaries': return cardSummaries(s)
    case 'card_expense_entries': return expenseEntries(s)
    case 'wallet_balances': return walletBalances(s)
    case 'notification_feed': return notificationFeed(s)
    case 'investment_members': case 'investment_movements': return []
    default: return (s as unknown as Record<string, Row[]>)[name] ?? null
  }
}

// RPCs ---------------------------------------------------------------------------------------------
class RpcError extends Error {}

function rpc(s: FakeState, name: string, a: Row): unknown {
  s.rpcCalls.push({ name, args: a })
  switch (name) {
    case 'create_card': {
      if (s.cards.some((c) => String(c.name).toLowerCase() === String(a.p_name).toLowerCase())) throw new RpcError('card_name_taken')
      const id = uuid()
      s.cards.push({
        id, family_id: ids.family, name: a.p_name, label: a.p_label ?? null, closing_day: a.p_closing_day, due_day: a.p_due_day,
        limit_cents: a.p_limit_cents ?? null, visibility: a.p_visibility, owner_id: a.p_visibility === 'private' ? ids.user : null,
        default_wallet_id: a.p_default_wallet_id ?? null, archived_at: null,
      })
      if (a.p_visibility === 'shared') s.card_members.push({ card_id: id, user_id: ids.user, permission: 'manage' })
      return id
    }
    case 'update_card': {
      const card = s.cards.find((c) => c.id === a.p_id)
      if (!card) throw new RpcError('card_not_found')
      Object.assign(card, { name: a.p_name, label: a.p_label ?? null, closing_day: a.p_closing_day, due_day: a.p_due_day, limit_cents: a.p_limit_cents ?? null, default_wallet_id: a.p_default_wallet_id ?? null })
      return null
    }
    case 'create_transaction': {
      const id = uuid()
      s.transactions.push({ id, wallet_id: a.p_wallet_id, kind: a.p_kind, amount_cents: a.p_amount_cents, description: a.p_description, note: a.p_note ?? null, category_id: a.p_category_id ?? null, occurred_on: a.p_occurred_on, transfer_group_id: null, created_by: ids.user, created_at: `${a.p_occurred_on}T12:00:00Z` })
      return id
    }
    case 'create_category': {
      const same = s.categories.find((c) => c.kind === a.p_kind && String(c.name).toLowerCase() === String(a.p_name).toLowerCase())
      if (same) throw new RpcError(same.archived_at ? 'category_exists_archived' : 'category_name_taken')
      const id = uuid()
      s.categories.push({ id, name: a.p_name, kind: a.p_kind, icon: a.p_icon, color: a.p_color, system_key: null, created_by: ids.user, archived_at: null })
      return id
    }
    case 'update_category': {
      const c = s.categories.find((x) => x.id === a.p_id)
      if (!c) throw new RpcError('category_not_found')
      Object.assign(c, { name: a.p_name, kind: a.p_kind, icon: a.p_icon, color: a.p_color })
      return null
    }
    case 'set_category_archived': {
      const c = s.categories.find((x) => x.id === a.p_id)
      if (!c) throw new RpcError('category_not_found')
      c.archived_at = a.p_archived ? `${TODAY}T12:00:00Z` : null
      return null
    }
    case 'refresh_notifications': refreshNotifications(s); return null
    case 'get_notification_preferences': return s.notification_preferences
    case 'save_notification_preferences':
      Object.assign(s.notification_preferences, { invoice_closing: a.p_invoice_closing, invoice_due: a.p_invoice_due, invoice_due_days: a.p_invoice_due_days, invoice_overdue: a.p_invoice_overdue })
      return null
    case 'mark_notifications_read':
      for (const n of s.notifications) if ((a.p_ids as string[]).includes(n.id as string)) n.read_at ??= `${TODAY}T12:00:00Z`
      return null
    case 'preview_card_purchase': {
      const card = s.cards.find((c) => c.id === a.p_card_id)
      if (!card) throw new RpcError('card_not_found')
      const first = (a.p_first_invoice_month as string | null)?.slice(0, 7) ?? firstInvoiceMonth(card, a.p_purchased_on as string)
      return split(Number(a.p_total_cents), Number(a.p_installments_count)).map((amount, i) => {
        const month = addMonths(first, i)
        return { number: i + 1, amount_cents: amount, reference_month: `${month}-01`, ...cycle(card, month) }
      })
    }
    case 'create_card_purchase': {
      const card = s.cards.find((c) => c.id === a.p_card_id)
      if (!card) throw new RpcError('card_not_found')
      return addPurchase(s, card, {
        description: a.p_description, purchased_on: a.p_purchased_on, total_cents: a.p_total_cents, installments_count: a.p_installments_count,
        category_id: a.p_category_id ?? null, kind: a.p_kind, first_invoice_month: a.p_first_invoice_month ?? null, note: a.p_note ?? null,
      })
    }
    case 'pay_card_invoice': {
      const inv = invoiceSummaries(s).find((i) => i.invoice_id === a.p_invoice_id)
      if (!inv) throw new RpcError('card_invoice_not_found')
      if (Number(a.p_amount_cents) > Number(inv.due_cents)) throw new RpcError('payment_exceeds_invoice')
      const wallet = s.wallets.find((w) => w.id === a.p_wallet_id)
      if (wallet?.kind === 'meal_voucher') throw new RpcError('voucher_not_allowed_for_card_payment')
      let txId: string | null = null
      if (wallet) {
        txId = uuid()
        const month = String(inv.reference_month).slice(0, 7).split('-').reverse().join('/')
        s.transactions.push({
          id: txId, wallet_id: wallet.id, kind: 'card_payment', amount_cents: a.p_amount_cents, description: `Pagamento da fatura Nubank ${month}`,
          note: a.p_note ?? null, category_id: null, occurred_on: a.p_paid_on, transfer_group_id: null, created_by: ids.user, created_at: `${a.p_paid_on}T23:00:00Z`,
        })
      }
      const id = uuid()
      s.card_invoice_payments.push({ id, invoice_id: inv.invoice_id, wallet_id: wallet?.id ?? null, amount_cents: a.p_amount_cents, paid_on: a.p_paid_on, note: a.p_note ?? null, wallet_transaction_id: txId })
      return id
    }
    default:
      throw new RpcError(`rpc_not_in_fake:${name}`)
  }
}

// PostgREST mínimo -------------------------------------------------------------------------------
function applyQuery(rows: Row[], params: URLSearchParams): Row[] {
  let out = [...rows]
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset'].includes(key)) continue
    const dot = raw.indexOf('.')
    const op = raw.slice(0, dot)
    const val = raw.slice(dot + 1)
    out = out.filter((r) => {
      const v = r[key]
      if (op === 'eq') return String(v) === val
      if (op === 'gte') return String(v) >= val
      if (op === 'lt') return String(v) < val
      if (op === 'is') return val === 'null' ? v == null : String(v) === val
      throw new Error(`filtro não suportado no fake: ${key}=${raw}`)
    })
  }
  const order = params.get('order')
  if (order) {
    const keys = order.split(',').map((o) => { const [col, dir] = o.split('.'); return { col: col!, desc: dir === 'desc' } })
    out.sort((x, y) => {
      for (const { col, desc } of keys) {
        const c = String(x[col] ?? '').localeCompare(String(y[col] ?? ''), 'pt-BR', { numeric: true })
        if (c !== 0) return desc ? -c : c
      }
      return 0
    })
  }
  const offset = Number(params.get('offset') ?? 0)
  const limit = params.get('limit')
  return out.slice(offset, limit == null ? undefined : offset + Number(limit))
}

function b64url(o: unknown) {
  return Buffer.from(JSON.stringify(o)).toString('base64url')
}

const user = { id: ids.user, aud: 'authenticated', role: 'authenticated', email: 'ana@exemplo.test', app_metadata: {}, user_metadata: { display_name: 'Ana Souza' }, created_at: '2026-01-01T00:00:00Z' }
const exp = 4102444800 // 2100-01-01
const session = {
  access_token: `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: ids.user, role: 'authenticated', exp, aud: 'authenticated' })}.x`,
  refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user,
}

/** Liga o Supabase falso na página e já deixa a pessoa autenticada. */
export async function installFakeSupabase(page: Page, state: FakeState) {
  await page.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value)
  }, ['sb-supabase-auth-token', JSON.stringify(session)] as const)

  await page.route(`${SUPABASE_URL}/**`, async (route: Route) => {
    const req = route.request()
    const url = new URL(req.url())
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    if (url.pathname.startsWith('/auth/v1/')) {
      if (url.pathname.endsWith('/user')) return json(200, user)
      if (url.pathname.endsWith('/logout')) return route.fulfill({ status: 204 })
      return json(200, session)
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.slice('/rest/v1/rpc/'.length)
      try {
        return json(200, rpc(state, name, (req.postDataJSON() as Row | null) ?? {}))
      } catch (e) {
        return json(400, { code: 'P0001', message: (e as Error).message, details: null, hint: null })
      }
    }
    if (url.pathname.startsWith('/rest/v1/') && req.method() === 'GET') {
      const rows = table(state, url.pathname.slice('/rest/v1/'.length))
      if (!rows) return json(404, { code: '42P01', message: `tabela fora do fake: ${url.pathname}` })
      return json(200, applyQuery(rows, url.searchParams))
    }
    return json(405, { code: 'fake', message: `método não suportado no fake: ${req.method()} ${url.pathname}` })
  })
}
