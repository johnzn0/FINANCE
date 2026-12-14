import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, ids, migrationFiles, readMigration } from './helpers'

type Ctx = Awaited<ReturnType<typeof createDb>>
let ctx: Ctx
let familyId: string
let anaMain: string
let anaVoucher: string
let betoMain: string
let caioMain: string
let food: string // categoria de despesa "Alimentação"
let salary: string // categoria de receita (inválida para compra)

const today = async (n = 0, tz = 'America/Sao_Paulo') =>
  (await ctx.admin(`select ((now() at time zone $2)::date + $1::int)::text as d`, [n, tz]))[0]!.d as string
const key = () => crypto.randomUUID()

type CardOpts = { vis?: string; label?: string | null; limit?: number | null; wallet?: string | null; key?: string | null }
const card = (uid: string, name: string, closing: number, due: number, o: CardOpts = {}) =>
  ctx
    .as(uid, `select public.create_card($1,$2,$3,$4,$5,$6,$7,$8) as id`, [
      name, closing, due, o.vis ?? 'private', o.label ?? null, o.limit ?? null, o.wallet ?? null, o.key ?? null,
    ])
    .then((r) => r[0]!.id as string)

type BuyOpts = { cat?: string | null; kind?: string; first?: string | null; note?: string | null; key?: string | null }
const buy = (uid: string, cardId: string, desc: string, date: string, total: number, n = 1, o: BuyOpts = {}) =>
  ctx
    .as(uid, `select public.create_card_purchase($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as id`, [
      cardId, desc, date, total, n, o.cat ?? null, o.kind ?? 'purchase', o.first ?? null, o.note ?? null, o.key ?? null,
    ])
    .then((r) => r[0]!.id as string)

const invoices = async (uid: string, cardId: string) =>
  (
    await ctx.as(
      uid,
      `select invoice_id, reference_month::text as month, closing_on::text as closing, due_on::text as due,
              total_cents::int as total, paid_cents::int as paid, due_cents::int as open, status, is_overdue
       from public.card_invoice_summaries where card_id = $1 order by reference_month`,
      [cardId],
    )
  ).map((r) => ({ ...r }))
const invoiceOf = async (uid: string, cardId: string, month: string) => (await invoices(uid, cardId)).find((i) => i.month === month)!

const installments = async (uid: string, purchaseId: string) =>
  ctx.as(
    uid,
    `select installment_number as n, amount_cents::int as cents, reference_month::text as month, entry_on::text as entry_on, kind
     from public.card_expense_entries where purchase_id = $1 order by installment_number`,
    [purchaseId],
  )

const pay = (uid: string, invoiceId: string, amount: number, date: string, wallet: string | null, k: string | null = null) =>
  ctx
    .as(uid, `select public.pay_card_invoice($1,$2,$3,$4,null,$5) as id`, [invoiceId, amount, date, wallet, k])
    .then((r) => r[0]!.id as string)

const balance = async (uid: string, wallet: string) =>
  Number((await ctx.as(uid, `select balance_cents from public.wallet_balances where wallet_id = $1`, [wallet]))[0]!.balance_cents)
const firstMonth = async (closing: number, due: number, d: string) =>
  (await ctx.admin(`select private.card_first_invoice_month($1,$2,$3)::text as m`, [closing, due, d]))[0]!.m as string
const cycle = async (closing: number, due: number, m: string) =>
  (await ctx.admin(`select closing_on::text as c, due_on::text as d from private.card_cycle_dates($1,$2,$3)`, [closing, due, m]))[0]!

beforeAll(async () => {
  ctx = await createDb()
  await ctx.seedUsers()
  const { as, admin } = ctx
  familyId = (await as(ids.ana, `select public.create_family('Família Ana') as id`))[0]!.id
  await as(ids.caio, `select public.create_family('Família Caio')`)
  const code = (await as(ids.ana, `select public.create_family_invite($1) as c`, [familyId]))[0]!.c
  await as(ids.beto, `select public.accept_family_invite($1)`, [code])
  anaMain = (await admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
  betoMain = (await admin(`select id from public.wallets where owner_id = $1`, [ids.beto]))[0]!.id
  caioMain = (await admin(`select id from public.wallets where owner_id = $1`, [ids.caio]))[0]!.id
  anaVoucher = (await as(ids.ana, `select public.create_wallet($1,'Vale','meal_voucher','private') as id`, [familyId]))[0]!.id
  food = (await admin(`select id from public.categories where family_id = $1 and name = 'Alimentação'`, [familyId]))[0]!.id
  salary = (await admin(`select id from public.categories where family_id = $1 and name = 'Salário'`, [familyId]))[0]!.id
  await as(ids.ana, `select public.create_transaction($1,'income',10000000,'Saldo','2025-01-02')`, [anaMain])
  await as(ids.beto, `select public.create_transaction($1,'income',10000000,'Saldo','2025-01-02')`, [betoMain])
}, 60000)
afterAll(async () => ctx.db.close())

// ---------------------------------------------------------------------------------------------
describe('datas da fatura (mês da fatura = mês do vencimento)', () => {
  const cases: [number, number, string, string, string, string][] = [
    // fecha, vence, compra,      fatura,       fechamento,   vencimento
    [25, 5, '2027-01-10', '2027-02-01', '2027-01-25', '2027-02-05'],
    [25, 5, '2027-01-25', '2027-03-01', '2027-02-25', '2027-03-05'], // no dia do fechamento → próxima
    [5, 15, '2027-03-04', '2027-03-01', '2027-03-05', '2027-03-15'],
    [5, 15, '2027-03-05', '2027-04-01', '2027-04-05', '2027-04-15'],
    [31, 10, '2027-02-28', '2027-04-01', '2027-03-31', '2027-04-10'], // fevereiro de 28 dias
    [31, 10, '2027-02-27', '2027-03-01', '2027-02-28', '2027-03-10'],
    [30, 8, '2028-02-29', '2028-04-01', '2028-03-30', '2028-04-08'], // bissexto
    [20, 31, '2027-02-10', '2027-02-01', '2027-02-20', '2027-02-28'], // vencimento 31 em fevereiro
    [25, 5, '2026-12-10', '2027-01-01', '2026-12-25', '2027-01-05'], // virada de ano
  ]
  it.each(cases)('fecha %i, vence %i, compra em %s → fatura %s', async (closing, due, date, month, closingOn, dueOn) => {
    expect(await firstMonth(closing, due, date)).toBe(month)
    expect(await cycle(closing, due, month)).toEqual({ c: closingOn, d: dueOn })
  })

  it('recusa ciclo inválido (mesmo dia, fora de 1–31, fechamento depois do dia 27 vencendo no mesmo mês)', async () => {
    for (const [c, d] of [[28, 31], [5, 5], [0, 10], [32, 1], [10, 0]]) {
      await expect(card(ids.ana, `Inválido ${c}/${d}`, c!, d!)).rejects.toThrow('card_invalid_cycle')
    }
    await expect(card(ids.ana, 'Fecha 28 vence 5', 28, 5)).resolves.toBeTruthy() // vence no mês seguinte: ok
  })

  it('status derivado: credit, empty, paid, open, partially_paid, closed, overdue', async () => {
    const st = async (total: number, paid: number, todayIs: string) =>
      (await ctx.admin(`select private.card_invoice_status($1,$2,'2027-01-25','2027-02-05',$3) as s`, [total, paid, todayIs]))[0]!.s
    expect(await st(-100, 0, '2027-01-10')).toBe('credit')
    expect(await st(0, 0, '2027-01-10')).toBe('empty')
    expect(await st(1000, 1000, '2027-03-01')).toBe('paid')
    expect(await st(1000, 300, '2027-01-24')).toBe('open') // pagamento antecipado, ainda aberta
    expect(await st(1000, 0, '2027-01-24')).toBe('open')
    expect(await st(1000, 0, '2027-01-25')).toBe('closed') // fechou no dia do fechamento
    expect(await st(1000, 300, '2027-02-01')).toBe('partially_paid')
    expect(await st(1000, 0, '2027-02-05')).toBe('closed') // vence hoje: ainda não vencida
    expect(await st(1000, 0, '2027-02-06')).toBe('overdue')
  })
})

// ---------------------------------------------------------------------------------------------
describe('parcelas', () => {
  it('divide sem perder centavos (resto na 1ª) e distribui em meses seguidos, inclusive na virada do ano', async () => {
    const c = await card(ids.ana, 'Parcelas', 25, 5)
    const p = await buy(ids.ana, c, 'Geladeira', '2025-12-10', 10000, 3, { cat: food })
    expect(await installments(ids.ana, p)).toEqual([
      { n: 1, cents: 3334, month: '2026-01-01', entry_on: '2026-01-05', kind: 'purchase' },
      { n: 2, cents: 3333, month: '2026-02-01', entry_on: '2026-02-05', kind: 'purchase' },
      { n: 3, cents: 3333, month: '2026-03-01', entry_on: '2026-03-05', kind: 'purchase' },
    ])
  })

  it('soma exata em totais "difíceis", à vista e no máximo de 60 parcelas', async () => {
    const c = await card(ids.ana, 'Somas', 10, 20)
    for (const [total, n] of [[1001, 7], [99999, 13], [5, 1], [60, 60], [123456789, 60]]) {
      const p = await buy(ids.ana, c, `Compra ${total}/${n}`, '2025-03-01', total!, n!)
      const rows = await installments(ids.ana, p)
      expect(rows.length).toBe(n)
      expect(rows.reduce((s, r) => s + r.cents, 0)).toBe(total)
      expect(Math.max(...rows.map((r) => r.cents)) - Math.min(...rows.map((r) => r.cents))).toBeLessThan(n!)
    }
  })

  it('recusa parcela de 0 centavo, nº de parcelas fora de 1–60 e estorno parcelado', async () => {
    const c = await card(ids.ana, 'Recusas', 10, 20)
    await expect(buy(ids.ana, c, 'x', '2025-03-01', 5, 6)).rejects.toThrow('installment_too_small')
    await expect(buy(ids.ana, c, 'x', '2025-03-01', 1000, 61)).rejects.toThrow('invalid_installments')
    await expect(buy(ids.ana, c, 'x', '2025-03-01', 1000, 0)).rejects.toThrow('invalid_installments')
    await expect(buy(ids.ana, c, 'x', '2025-03-01', 1000, 2, { kind: 'refund' })).rejects.toThrow('invalid_installments')
    await expect(buy(ids.ana, c, 'x', '2025-03-01', 0)).rejects.toThrow('invalid_amount')
    await expect(buy(ids.ana, c, '  ', '2025-03-01', 100)).rejects.toThrow('invalid_description')
    await expect(buy(ids.ana, c, 'x', '2025-03-01', 100, 1, { cat: salary })).rejects.toThrow('invalid_category')
  })

  it('compra no futuro é recusada; hoje (fuso do núcleo) é aceita', async () => {
    const c = await card(ids.ana, 'Hoje', 10, 20)
    await expect(buy(ids.ana, c, 'Amanhã', await today(1), 100)).rejects.toThrow('invalid_date')
    await expect(buy(ids.ana, c, 'Hoje', await today(), 100)).resolves.toBeTruthy()
  })

  it('a prévia mostra exatamente o que a compra cria e não grava nada', async () => {
    const c = await card(ids.ana, 'Prévia', 25, 5)
    const before = (await ctx.admin(`select count(*)::int as n from public.card_purchases`))[0]!.n
    const preview = await ctx.as(
      ids.ana,
      `select number as n, amount_cents::int as cents, reference_month::text as month, due_on::text as entry_on
       from public.preview_card_purchase($1,'2025-05-26',25000,4)`,
      [c],
    )
    expect((await ctx.admin(`select count(*)::int as n from public.card_purchases`))[0]!.n).toBe(before)
    const p = await buy(ids.ana, c, 'TV', '2025-05-26', 25000, 4)
    expect((await installments(ids.ana, p)).map(({ kind: _k, ...r }) => r)).toEqual(preview)
    expect(preview[0]).toEqual({ n: 1, cents: 6250, month: '2025-07-01', entry_on: '2025-07-05' }) // após o fechamento
  })

  it('mês da 1ª fatura editável dentro do intervalo (−1 a +2 meses do sugerido)', async () => {
    const c = await card(ids.ana, 'Primeira fatura', 25, 5)
    const p = await buy(ids.ana, c, 'Ajustada', '2025-05-10', 300, 1, { first: '2025-08-01' })
    expect((await installments(ids.ana, p))[0]!.month).toBe('2025-08-01')
    await expect(buy(ids.ana, c, 'Longe', '2025-05-10', 300, 1, { first: '2025-09-01' })).rejects.toThrow('invalid_first_invoice_month')
    await expect(buy(ids.ana, c, 'Antes', '2025-05-10', 300, 1, { first: '2025-04-01' })).rejects.toThrow('invalid_first_invoice_month')
    await expect(buy(ids.ana, c, 'Um antes', '2025-05-10', 300, 1, { first: '2025-05-01' })).resolves.toBeTruthy()
  })
})

// ---------------------------------------------------------------------------------------------
describe('fatura, saldo e limite', () => {
  it('parcela NÃO mexe no saldo da carteira; o pagamento sim', async () => {
    const c = await card(ids.ana, 'Saldo', 25, 5, { wallet: anaMain })
    const b0 = await balance(ids.ana, anaMain)
    await buy(ids.ana, c, 'Mercado', '2025-04-10', 30000, 3, { cat: food })
    expect(await balance(ids.ana, anaMain)).toBe(b0)
    const inv = await invoiceOf(ids.ana, c, '2025-05-01')
    await pay(ids.ana, inv.invoice_id, 10000, '2025-05-05', anaMain)
    expect(await balance(ids.ana, anaMain)).toBe(b0 - 10000)
    const [tx] = await ctx.as(ids.ana, `select kind, description, amount_cents::int as c, category_id from public.transactions where wallet_id = $1 and kind = 'card_payment'`, [anaMain])
    expect(tx).toEqual({ kind: 'card_payment', description: 'Pagamento da fatura Saldo 05/2025', c: 10000, category_id: null })
    const sched = (await ctx.as(ids.ana, `select scheduled_cents::int as s from public.wallet_balances where wallet_id = $1`, [anaMain]))[0]!.s
    expect(sched).toBe(0)
  })

  it('total, estorno e saldo credor', async () => {
    const c = await card(ids.ana, 'Estornos', 25, 5)
    await buy(ids.ana, c, 'Camisa', '2025-04-10', 8000, 1, { cat: food })
    await buy(ids.ana, c, 'Devolução', '2025-04-12', 3000, 1, { kind: 'refund', cat: food })
    const may = await invoiceOf(ids.ana, c, '2025-05-01')
    expect({ total: may.total, open: may.open }).toEqual({ total: 5000, open: 5000 })
    const [row] = await ctx.as(ids.ana, `select charges_cents::int as ch, credits_cents::int as cr from public.card_invoice_summaries where invoice_id = $1`, [may.invoice_id])
    expect(row).toEqual({ ch: 8000, cr: 3000 })
    await buy(ids.ana, c, 'Crédito maior', '2025-05-10', 2000, 1, { kind: 'refund' })
    const jun = await invoiceOf(ids.ana, c, '2025-06-01')
    expect({ total: jun.total, open: jun.open, status: jun.status }).toEqual({ total: -2000, open: 0, status: 'credit' })
    await expect(pay(ids.ana, jun.invoice_id, 100, '2025-06-05', anaMain)).rejects.toThrow('card_invoice_not_payable')
  })

  it('fatura aberta e próximo vencimento no resumo do cartão', async () => {
    const c = await card(ids.ana, 'Resumo', 25, 5)
    const d = await today()
    await buy(ids.ana, c, 'Hoje', d, 1500)
    const [s] = await ctx.as(ids.ana, `select open_month::text as m, open_total_cents::int as t, next_due_cents::int as nd, next_due_on::text as ndo from public.card_summaries where card_id = $1`, [c])
    const month = await firstMonth(25, 5, d)
    const inv = await invoiceOf(ids.ana, c, month)
    expect(inv.status).toBe('open')
    expect(s).toEqual({ m: month, t: 1500, nd: 1500, ndo: inv.due })
  })

  it('limite disponível = limite − (parcelas em aberto − pagamentos); compra acima do limite é aceita', async () => {
    const c = await card(ids.ana, 'Limite', 25, 5, { limit: 100000 })
    const avail = async () => (await ctx.as(ids.ana, `select available_cents::int as a, outstanding_cents::int as o from public.card_summaries where card_id = $1`, [c]))[0]!
    expect(await avail()).toEqual({ a: 100000, o: 0 })
    await buy(ids.ana, c, 'Notebook', '2025-04-10', 30000, 3)
    expect(await avail()).toEqual({ a: 70000, o: 30000 })
    await pay(ids.ana, (await invoiceOf(ids.ana, c, '2025-05-01')).invoice_id, 10000, '2025-05-05', anaMain)
    expect(await avail()).toEqual({ a: 80000, o: 20000 })
    await buy(ids.ana, c, 'Viagem', '2025-04-11', 90000)
    expect(await avail()).toEqual({ a: -10000, o: 110000 })
    const noLimit = await card(ids.ana, 'Sem limite', 25, 5)
    expect((await ctx.as(ids.ana, `select available_cents from public.card_summaries where card_id = $1`, [noLimit]))[0]!.available_cents).toBeNull()
  })
})

// ---------------------------------------------------------------------------------------------
describe('pagamento de fatura', () => {
  it('parcial e depois total; status e vencimento', async () => {
    const c = await card(ids.ana, 'Pagamentos', 25, 5)
    await buy(ids.ana, c, 'Conserto', '2025-04-10', 50000)
    const inv = await invoiceOf(ids.ana, c, '2025-05-01')
    expect({ status: inv.status, overdue: inv.is_overdue }).toEqual({ status: 'overdue', overdue: true })
    await pay(ids.ana, inv.invoice_id, 20000, '2025-05-05', anaMain)
    let now = await invoiceOf(ids.ana, c, '2025-05-01')
    expect({ paid: now.paid, open: now.open, status: now.status, overdue: now.is_overdue }).toEqual({ paid: 20000, open: 30000, status: 'partially_paid', overdue: true })
    await expect(pay(ids.ana, inv.invoice_id, 30001, '2025-05-06', anaMain)).rejects.toThrow('payment_exceeds_invoice')
    await pay(ids.ana, inv.invoice_id, 30000, '2025-05-06', anaMain)
    now = await invoiceOf(ids.ana, c, '2025-05-01')
    expect({ paid: now.paid, open: now.open, status: now.status, overdue: now.is_overdue }).toEqual({ paid: 50000, open: 0, status: 'paid', overdue: false })
    await expect(pay(ids.ana, inv.invoice_id, 1, '2025-05-06', anaMain)).rejects.toThrow('payment_exceeds_invoice')
  })

  it('valida valor e data (sem pagamento no futuro)', async () => {
    const c = await card(ids.ana, 'Validações', 25, 5)
    await buy(ids.ana, c, 'Algo', '2025-04-10', 1000)
    const inv = await invoiceOf(ids.ana, c, '2025-05-01')
    await expect(pay(ids.ana, inv.invoice_id, 0, '2025-05-05', anaMain)).rejects.toThrow('invalid_amount')
    await expect(pay(ids.ana, inv.invoice_id, 100, await today(1), anaMain)).rejects.toThrow('invalid_date')
    await expect(pay(ids.ana, inv.invoice_id, 100, await today(), anaMain)).resolves.toBeTruthy()
  })

  it('sem carteira: marca o pagamento, não cria lançamento, não mexe em saldo', async () => {
    const c = await card(ids.ana, 'Pago fora', 25, 5)
    await buy(ids.ana, c, 'Algo', '2025-04-10', 7000)
    const inv = await invoiceOf(ids.ana, c, '2025-05-01')
    const b0 = await balance(ids.ana, anaMain)
    const txs0 = (await ctx.admin(`select count(*)::int as n from public.transactions`))[0]!.n
    const id = await pay(ids.ana, inv.invoice_id, 7000, '2025-05-05', null)
    expect((await invoiceOf(ids.ana, c, '2025-05-01')).status).toBe('paid')
    expect(await balance(ids.ana, anaMain)).toBe(b0)
    expect((await ctx.admin(`select count(*)::int as n from public.transactions`))[0]!.n).toBe(txs0)
    expect((await ctx.as(ids.ana, `select wallet_id, wallet_transaction_id from public.card_invoice_payments where id = $1`, [id]))[0]).toEqual({ wallet_id: null, wallet_transaction_id: null })
  })

  it('vale-alimentação, carteira sem acesso e carteira de outro núcleo são recusados', async () => {
    const c = await card(ids.ana, 'Carteiras', 25, 5)
    await buy(ids.ana, c, 'Algo', '2025-04-10', 7000)
    const inv = await invoiceOf(ids.ana, c, '2025-05-01')
    await expect(pay(ids.ana, inv.invoice_id, 100, '2025-05-05', anaVoucher)).rejects.toThrow('voucher_not_allowed_for_card_payment')
    await expect(pay(ids.ana, inv.invoice_id, 100, '2025-05-05', betoMain)).rejects.toThrow('no_wallet_access')
    await expect(pay(ids.ana, inv.invoice_id, 100, '2025-05-05', caioMain)).rejects.toThrow('no_wallet_access')
    await expect(card(ids.ana, 'Padrão vale', 25, 5, { wallet: anaVoucher })).rejects.toThrow('voucher_not_allowed_for_card_payment')
    await expect(card(ids.ana, 'Padrão alheia', 25, 5, { wallet: betoMain })).rejects.toThrow('no_wallet_access')
    expect((await invoiceOf(ids.ana, c, '2025-05-01')).paid).toBe(0) // nada ficou pela metade
  })

  it('duplo clique: mesma chave devolve o mesmo pagamento, um só lançamento', async () => {
    const c = await card(ids.ana, 'Duplo clique', 25, 5)
    await buy(ids.ana, c, 'Algo', '2025-04-10', 9000)
    const inv = await invoiceOf(ids.ana, c, '2025-05-01')
    const k = key()
    const b0 = await balance(ids.ana, anaMain)
    const a = await pay(ids.ana, inv.invoice_id, 9000, '2025-05-05', anaMain, k)
    const b = await pay(ids.ana, inv.invoice_id, 9000, '2025-05-05', anaMain, k)
    expect(a).toBe(b)
    expect(await balance(ids.ana, anaMain)).toBe(b0 - 9000)
    expect((await ctx.admin(`select count(*)::int as n from public.card_invoice_payments where invoice_id = $1`, [inv.invoice_id]))[0]!.n).toBe(1)
  })

  it('o lançamento do pagamento não se edita nem se exclui pelo Histórico', async () => {
    const c = await card(ids.ana, 'Trava', 25, 5)
    await buy(ids.ana, c, 'Algo', '2025-04-10', 4000)
    const pid = await pay(ids.ana, (await invoiceOf(ids.ana, c, '2025-05-01')).invoice_id, 4000, '2025-05-05', anaMain)
    const txId = (await ctx.admin(`select wallet_transaction_id as t from public.card_invoice_payments where id = $1`, [pid]))[0]!.t
    await expect(ctx.as(ids.ana, `select public.update_transaction($1, 1, 'x', '2025-05-05')`, [txId])).rejects.toThrow('linked_to_card_payment')
    await expect(ctx.as(ids.ana, `select public.delete_transaction($1)`, [txId])).rejects.toThrow('linked_to_card_payment')
  })

  it('estornar pagamento exclui o pagamento e o lançamento juntos e devolve o saldo', async () => {
    const c = await card(ids.ana, 'Estornar pagamento', 25, 5)
    await buy(ids.ana, c, 'Algo', '2025-04-10', 6000)
    const inv = await invoiceOf(ids.ana, c, '2025-05-01')
    const b0 = await balance(ids.ana, anaMain)
    const pid = await pay(ids.ana, inv.invoice_id, 6000, '2025-05-05', anaMain)
    expect(await balance(ids.ana, anaMain)).toBe(b0 - 6000)
    await ctx.as(ids.ana, `select public.delete_card_invoice_payment($1)`, [pid])
    expect(await balance(ids.ana, anaMain)).toBe(b0)
    expect((await invoiceOf(ids.ana, c, '2025-05-01')).open).toBe(6000)
    expect((await ctx.as(ids.ana, `select 1 from public.card_invoice_payments where id = $1`, [pid])).length).toBe(0)
    const txId = (await ctx.admin(`select wallet_transaction_id as t from public.card_invoice_payments where id = $1`, [pid]))[0]!.t
    expect((await ctx.admin(`select deleted_at is not null as d from public.transactions where id = $1`, [txId]))[0]!.d).toBe(true)
    await expect(ctx.as(ids.ana, `select public.delete_card_invoice_payment($1)`, [pid])).rejects.toThrow('card_payment_not_found')
  })
})

// ---------------------------------------------------------------------------------------------
describe('edição, exclusão e cancelamento de compras', () => {
  const update = (uid: string, id: string, desc: string, date: string, total: number, n: number, cat: string | null = null, first: string | null = null) =>
    ctx.as(uid, `select public.update_card_purchase($1,$2,$3,$4,$5,$6,$7,null)`, [id, desc, date, total, n, cat, first])

  it('sem pagamento: editar regenera as parcelas; excluir remove tudo', async () => {
    const c = await card(ids.ana, 'Editar', 25, 5)
    const p = await buy(ids.ana, c, 'Sofá', '2025-04-10', 30000, 3)
    await update(ids.ana, p, 'Sofá retrátil', '2025-04-10', 40000, 4, food)
    const rows = await installments(ids.ana, p)
    expect(rows.map((r) => r.cents)).toEqual([10000, 10000, 10000, 10000])
    expect((await ctx.admin(`select count(*)::int as n from public.card_installments where purchase_id = $1 and deleted_at is not null`, [p]))[0]!.n).toBe(3)
    await ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [p])
    expect(await installments(ids.ana, p)).toEqual([])
    expect((await ctx.as(ids.ana, `select 1 from public.card_purchases where id = $1`, [p])).length).toBe(0)
    await expect(ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [p])).rejects.toThrow('card_purchase_not_found')
  })

  it('fatura com pagamento trava valor/data/parcelas, mas não descrição e categoria; estornar o pagamento destrava', async () => {
    const c = await card(ids.ana, 'Travada', 25, 5)
    const p = await buy(ids.ana, c, 'Bicicleta', '2025-04-10', 30000, 3)
    const pid = await pay(ids.ana, (await invoiceOf(ids.ana, c, '2025-05-01')).invoice_id, 5000, '2025-05-05', anaMain)
    await expect(update(ids.ana, p, 'Bicicleta', '2025-04-10', 29000, 3)).rejects.toThrow('card_invoice_locked')
    await expect(update(ids.ana, p, 'Bicicleta', '2025-04-11', 30000, 3)).rejects.toThrow('card_invoice_locked')
    await expect(update(ids.ana, p, 'Bicicleta', '2025-04-10', 30000, 2)).rejects.toThrow('card_invoice_locked')
    await expect(ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [p])).rejects.toThrow('card_invoice_locked')
    await update(ids.ana, p, 'Bicicleta aro 29', '2025-04-10', 30000, 3, food)
    expect((await ctx.as(ids.ana, `select description, category_id from public.card_purchases where id = $1`, [p]))[0]).toEqual({ description: 'Bicicleta aro 29', category_id: food })
    await ctx.as(ids.ana, `select public.delete_card_invoice_payment($1)`, [pid])
    await expect(ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [p])).resolves.toBeTruthy()
  })

  it('cancelar parcelas restantes mantém as já pagas e impede ressuscitar as canceladas', async () => {
    const c = await card(ids.ana, 'Cancelar', 25, 5)
    const p = await buy(ids.ana, c, 'Curso', '2025-04-10', 30000, 3)
    const pid = await pay(ids.ana, (await invoiceOf(ids.ana, c, '2025-05-01')).invoice_id, 10000, '2025-05-05', anaMain)
    expect((await ctx.as(ids.ana, `select public.cancel_card_purchase_remaining($1) as n`, [p]))[0]!.n).toBe(2)
    expect((await installments(ids.ana, p)).map((r) => r.n)).toEqual([1])
    expect((await invoiceOf(ids.ana, c, '2025-06-01')).total).toBe(0)
    await expect(ctx.as(ids.ana, `select public.cancel_card_purchase_remaining($1)`, [p])).rejects.toThrow('nothing_to_cancel')
    await ctx.as(ids.ana, `select public.delete_card_invoice_payment($1)`, [pid])
    await expect(update(ids.ana, p, 'Curso', '2025-04-10', 31000, 3)).rejects.toThrow('card_purchase_canceled')
    await expect(update(ids.ana, p, 'Curso de inglês', '2025-04-10', 30000, 3)).resolves.toBeTruthy() // descrição continua editável
  })

  it('estorno que deixaria uma fatura paga com pago > total é recusado', async () => {
    const c = await card(ids.ana, 'Sobrepago', 25, 5)
    await buy(ids.ana, c, 'Tênis', '2025-04-10', 5000)
    await pay(ids.ana, (await invoiceOf(ids.ana, c, '2025-05-01')).invoice_id, 5000, '2025-05-05', anaMain)
    await expect(buy(ids.ana, c, 'Devolução', '2025-04-20', 1000, 1, { kind: 'refund' })).rejects.toThrow('card_invoice_overpaid')
    expect((await invoiceOf(ids.ana, c, '2025-05-01')).total).toBe(5000) // desfeito por inteiro
    await expect(buy(ids.ana, c, 'Devolução', '2025-04-20', 1000, 1, { kind: 'refund', first: '2025-06-01' })).resolves.toBeTruthy()
  })

  it('mudar os dias do cartão recalcula só faturas abertas sem pagamento', async () => {
    const c = await card(ids.ana, 'Novos dias', 25, 5)
    await buy(ids.ana, c, 'Antiga', '2025-04-10', 1000)
    const d = await today()
    await buy(ids.ana, c, 'Atual', d, 1000)
    const openMonth = await firstMonth(25, 5, d)
    await ctx.as(ids.ana, `select public.update_card($1,'Novos dias',26,6)`, [c])
    expect(await invoiceOf(ids.ana, c, '2025-05-01')).toMatchObject({ closing: '2025-04-25', due: '2025-05-05' })
    const expected = await cycle(26, 6, openMonth)
    const open = await invoiceOf(ids.ana, c, openMonth)
    // a fatura aberta só é recalculada se hoje ainda for antes do fechamento novo E do antigo
    if (d < expected.c) expect({ closing: open.closing, due: open.due }).toEqual({ closing: expected.c, due: expected.d })
  })

  it('cartão arquivado: sem compras novas; faturas continuam pagáveis', async () => {
    const c = await card(ids.ana, 'Arquivado', 25, 5)
    await buy(ids.ana, c, 'Algo', '2025-04-10', 2000)
    await ctx.as(ids.ana, `select public.archive_card($1)`, [c])
    await expect(buy(ids.ana, c, 'Nova', '2025-04-11', 100)).rejects.toThrow('card_archived')
    await expect(pay(ids.ana, (await invoiceOf(ids.ana, c, '2025-05-01')).invoice_id, 2000, '2025-05-05', anaMain)).resolves.toBeTruthy()
    await expect(card(ids.ana, 'Arquivado', 25, 5)).resolves.toBeTruthy() // nome liberado
  })
})

// ---------------------------------------------------------------------------------------------
describe('idempotência e auditoria', () => {
  it('mesma chave não duplica cartão nem compra', async () => {
    const k1 = key()
    const a = await card(ids.ana, 'Idem', 25, 5, { key: k1 })
    expect(await card(ids.ana, 'Idem', 25, 5, { key: k1 })).toBe(a)
    const k2 = key()
    const p1 = await buy(ids.ana, a, 'Mesma', '2025-04-10', 3000, 3, { key: k2 })
    const p2 = await buy(ids.ana, a, 'Mesma', '2025-04-10', 3000, 3, { key: k2 })
    expect(p1).toBe(p2)
    expect((await ctx.admin(`select count(*)::int as n from public.card_installments where card_id = $1`, [a]))[0]!.n).toBe(3)
  })

  it('registra criar, editar, excluir, pagar e estornar com antes/depois', async () => {
    const c = await card(ids.ana, 'Auditoria', 25, 5)
    const p = await buy(ids.ana, c, 'Item', '2025-04-10', 2000, 2)
    await ctx.as(ids.ana, `select public.update_card_purchase($1,'Item editado','2025-04-10',2000,2,null,null,null)`, [p])
    const pid = await pay(ids.ana, (await invoiceOf(ids.ana, c, '2025-05-01')).invoice_id, 1000, '2025-05-05', anaMain)
    await ctx.as(ids.ana, `select public.delete_card_invoice_payment($1)`, [pid])
    await ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [p])
    const ev = await ctx.as(ids.ana, `select entity, action, actor_id, before is not null as b, after is not null as a from public.card_events where card_id = $1 order by id`, [c])
    expect(ev.map((e) => `${e.entity}:${e.action}`)).toEqual([
      'card:create', 'purchase:create', 'purchase:update', 'payment:create', 'payment:delete', 'purchase:delete',
    ])
    expect(ev.every((e) => e.actor_id === ids.ana)).toBe(true)
    const upd = (await ctx.as(ids.ana, `select before->>'description' as b, after->>'description' as a, jsonb_array_length(after->'installments') as n from public.card_events where entity_id = $1 and action = 'update'`, [p]))[0]
    expect(upd).toEqual({ b: 'Item', a: 'Item editado', n: 2 })
  })
})

// ---------------------------------------------------------------------------------------------
describe('acesso e privacidade', () => {
  let betoCard: string
  let betoInvoice: string
  let betoPurchase: string
  let betoPayment: string

  beforeAll(async () => {
    betoCard = await card(ids.beto, 'Cartão do Beto', 25, 5)
    betoPurchase = await buy(ids.beto, betoCard, 'Presente', '2025-04-10', 5000, 2)
    betoInvoice = (await invoiceOf(ids.beto, betoCard, '2025-05-01')).invoice_id
    betoPayment = await pay(ids.beto, betoInvoice, 1000, '2025-05-05', betoMain)
  })

  const everything = (uid: string) =>
    Promise.all([
      ctx.as(uid, `select 1 from public.cards where id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_invoices where card_id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_purchases where card_id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_installments where card_id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_invoice_payments where card_id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_events where card_id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_invoice_summaries where card_id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_summaries where card_id = $1`, [betoCard]),
      ctx.as(uid, `select 1 from public.card_expense_entries where card_id = $1`, [betoCard]),
    ]).then((rs) => rs.map((r) => r.length))

  it('o titular vê tudo', async () => {
    expect((await everything(ids.beto)).every((n) => n > 0)).toBe(true)
  })

  it('o administrador NÃO vê cartão privado do integrante (tabelas, views e auditoria) nem consegue alterá-lo', async () => {
    expect(await everything(ids.ana)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0])
    await expect(buy(ids.ana, betoCard, 'x', '2025-04-10', 100)).rejects.toThrow('card_not_found')
    await expect(ctx.as(ids.ana, `select * from public.preview_card_purchase($1,'2025-04-10',100,1)`, [betoCard])).rejects.toThrow('card_not_found')
    await expect(ctx.as(ids.ana, `select public.update_card($1,'x',25,5)`, [betoCard])).rejects.toThrow('card_not_found')
    await expect(ctx.as(ids.ana, `select public.archive_card($1)`, [betoCard])).rejects.toThrow('card_not_found')
    await expect(ctx.as(ids.ana, `select public.update_card_purchase($1,'x','2025-04-10',100,1,null,null,null)`, [betoPurchase])).rejects.toThrow('card_purchase_not_found')
    await expect(ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [betoPurchase])).rejects.toThrow('card_purchase_not_found')
    await expect(ctx.as(ids.ana, `select public.cancel_card_purchase_remaining($1)`, [betoPurchase])).rejects.toThrow('card_purchase_not_found')
    await expect(pay(ids.ana, betoInvoice, 100, '2025-05-05', anaMain)).rejects.toThrow('card_invoice_not_found')
    await expect(ctx.as(ids.ana, `select public.delete_card_invoice_payment($1)`, [betoPayment])).rejects.toThrow('card_payment_not_found')
  })

  it('"não existe" e "sem acesso" dão o mesmo erro', async () => {
    const ghost = '00000000-0000-4000-8000-0000000000ff'
    await expect(buy(ids.ana, ghost, 'x', '2025-04-10', 100)).rejects.toThrow('card_not_found')
    await expect(pay(ids.ana, ghost, 100, '2025-05-05', anaMain)).rejects.toThrow('card_invoice_not_found')
    await expect(ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [ghost])).rejects.toThrow('card_purchase_not_found')
    await expect(ctx.as(ids.ana, `select public.delete_card_invoice_payment($1)`, [ghost])).rejects.toThrow('card_payment_not_found')
  })

  it('outro núcleo e quem não tem núcleo não veem nada', async () => {
    expect(await everything(ids.caio)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(await everything(ids.dani)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0])
    await expect(card(ids.dani, 'Sem núcleo', 25, 5)).rejects.toThrow('not_family_member')
    await expect(pay(ids.caio, betoInvoice, 100, '2025-05-05', caioMain)).rejects.toThrow('card_invoice_not_found')
  })

  it('anônimo não lê tabelas/views nem chama RPCs; funções privadas não são chamáveis', async () => {
    for (const t of ['cards', 'card_members', 'card_invoices', 'card_purchases', 'card_installments', 'card_invoice_payments', 'card_events', 'card_invoice_summaries', 'card_summaries', 'card_expense_entries']) {
      await expect(ctx.asAnon(`select 1 from public.${t}`)).rejects.toThrow(/permission denied/)
    }
    await expect(ctx.asAnon(`select public.create_card('x',25,5,'private')`)).rejects.toThrow(/permission denied/)
    await expect(ctx.asAnon(`select public.pay_card_invoice($1,1,'2025-05-05')`, [betoInvoice])).rejects.toThrow(/permission denied/)
    await expect(ctx.as('', `select public.create_card('x',25,5,'private')`)).rejects.toThrow('not_authenticated')
    await expect(ctx.as(ids.ana, `select private.card_generate_installments($1)`, [betoPurchase])).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.ana, `select private.card_log($1,$2,'card',$1,'create',null,null)`, [betoCard, familyId])).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.ana, `select private.family_today($1)`, [familyId])).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.ana, `insert into public.card_installments (purchase_id, card_id, invoice_id, number, amount_cents) values ($1,$2,$3,9,1)`, [betoPurchase, betoCard, betoInvoice])).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.beto, `update public.card_purchases set total_cents = 1 where id = $1`, [betoPurchase])).rejects.toThrow(/permission denied/)
  })

  it('cartão privado não aceita participantes', async () => {
    await expect(ctx.as(ids.beto, `select public.set_card_member($1,$2,'view')`, [betoCard, ids.ana])).rejects.toThrow('card_not_shared')
  })
})

describe('cartão compartilhado: matriz de permissões', () => {
  let shared: string
  let invoice: string

  it('criar compartilhado exige administrador ou permissão individual', async () => {
    await expect(card(ids.beto, 'Compartilhado do Beto', 25, 5, { vis: 'shared' })).rejects.toThrow('cannot_create_shared_card')
    shared = await card(ids.ana, 'Cartão da casa', 25, 5, { vis: 'shared', limit: 500000 })
    await buy(ids.ana, shared, 'Supermercado', '2025-04-10', 20000, 1, { cat: food })
    invoice = (await invoiceOf(ids.ana, shared, '2025-05-01')).invoice_id
    expect((await ctx.as(ids.ana, `select permission from public.card_members where card_id = $1 and user_id = $2`, [shared, ids.ana]))[0]!.permission).toBe('manage')
  })

  it('sem linha em card_members o integrante não vê', async () => {
    expect((await ctx.as(ids.beto, `select 1 from public.cards where id = $1`, [shared])).length).toBe(0)
  })

  it('view: lê, mas não compra nem paga', async () => {
    await ctx.as(ids.ana, `select public.set_card_member($1,$2,'view')`, [shared, ids.beto])
    expect((await ctx.as(ids.beto, `select 1 from public.card_expense_entries where card_id = $1`, [shared])).length).toBe(1)
    await expect(buy(ids.beto, shared, 'x', '2025-04-10', 100)).rejects.toThrow('no_card_access')
    await expect(pay(ids.beto, invoice, 100, '2025-05-05', betoMain)).rejects.toThrow('no_card_access')
  })

  it('edit: compra e paga com a própria carteira, mas não com a carteira privada de outra pessoa nem edita o cartão', async () => {
    await ctx.as(ids.ana, `select public.set_card_member($1,$2,'edit')`, [shared, ids.beto])
    await expect(buy(ids.beto, shared, 'Farmácia', '2025-04-12', 3000)).resolves.toBeTruthy()
    await expect(pay(ids.beto, invoice, 1000, '2025-05-05', anaMain)).rejects.toThrow('no_wallet_access')
    await expect(pay(ids.beto, invoice, 1000, '2025-05-05', betoMain)).resolves.toBeTruthy()
    await expect(ctx.as(ids.beto, `select public.update_card($1,'Renomeado',25,5)`, [shared])).rejects.toThrow('no_card_access')
    await expect(ctx.as(ids.beto, `select public.set_card_member($1,$2,'manage')`, [shared, ids.beto])).rejects.toThrow('no_card_access')
  })

  it('pagamento com carteira privada: quem vê o cartão vê o pagamento, mas não o lançamento da carteira', async () => {
    const pid = await pay(ids.ana, invoice, 2000, '2025-05-06', anaMain)
    expect((await ctx.as(ids.beto, `select amount_cents::int as c from public.card_invoice_payments where id = $1`, [pid]))[0]!.c).toBe(2000)
    const txId = (await ctx.admin(`select wallet_transaction_id as t from public.card_invoice_payments where id = $1`, [pid]))[0]!.t
    expect((await ctx.as(ids.beto, `select 1 from public.transactions where id = $1`, [txId])).length).toBe(0)
    expect((await ctx.as(ids.beto, `select 1 from public.wallets where id = $1`, [anaMain])).length).toBe(0)
    // e quem não acessa a carteira não estorna esse pagamento
    await expect(ctx.as(ids.beto, `select public.delete_card_invoice_payment($1)`, [pid])).rejects.toThrow('no_wallet_access')
  })

  it('manage: edita o cartão e gerencia participantes; nunca fica sem gerente', async () => {
    await expect(ctx.as(ids.ana, `select public.set_card_member($1,$2,'view')`, [shared, ids.ana])).rejects.toThrow('cannot_remove_last_manager')
    await expect(ctx.as(ids.ana, `select public.remove_card_member($1,$2)`, [shared, ids.ana])).rejects.toThrow('cannot_remove_last_manager')
    await ctx.as(ids.ana, `select public.set_card_member($1,$2,'manage')`, [shared, ids.beto])
    await ctx.as(ids.beto, `select public.update_card($1,'Cartão da família',25,5,'Visa',600000,null)`, [shared])
    expect((await ctx.as(ids.ana, `select name, label from public.cards where id = $1`, [shared]))[0]).toEqual({ name: 'Cartão da família', label: 'Visa' })
    await expect(ctx.as(ids.ana, `select public.set_card_member($1,$2,'view')`, [shared, ids.caio])).rejects.toThrow('not_family_member')
    await ctx.as(ids.beto, `select public.remove_card_member($1,$2)`, [shared, ids.beto])
    expect((await ctx.as(ids.beto, `select 1 from public.cards where id = $1`, [shared])).length).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------
describe('fuso do núcleo', () => {
  it('"hoje" segue families.timezone para aceitar a data da compra', async () => {
    const c = await card(ids.ana, 'Fuso', 25, 5)
    const kiritimati = await today(0, 'Pacific/Kiritimati') // UTC+14: sempre à frente de Pago Pago (UTC−11)
    await ctx.admin(`update public.families set timezone = 'Pacific/Pago_Pago' where id = $1`, [familyId])
    try {
      await expect(buy(ids.ana, c, 'Ainda é ontem aqui', kiritimati, 100)).rejects.toThrow('invalid_date')
      await ctx.admin(`update public.families set timezone = 'Pacific/Kiritimati' where id = $1`, [familyId])
      await expect(buy(ids.ana, c, 'Já é hoje aqui', kiritimati, 100)).resolves.toBeTruthy()
    } finally {
      await ctx.admin(`update public.families set timezone = 'America/Sao_Paulo' where id = $1`, [familyId])
    }
  })
})

describe('atualização de um banco existente para o módulo de cartão', () => {
  it('saldos e lançamentos continuam iguais depois das migrações 11–15', async () => {
    const files = migrationFiles()
    const cut = files.findIndex((f) => f.includes('0011'))
    const old = await createDb(files.slice(0, cut))
    await old.seedUsers()
    await old.as(ids.ana, `select public.create_family('Antiga')`)
    const w = (await old.admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
    await old.as(ids.ana, `select public.create_transaction($1, 'income', 50000, 'Salário', '2025-06-01')`, [w])
    await old.as(ids.ana, `select public.create_transaction($1, 'expense', 12345, 'Mercado', '2025-06-02')`, [w])
    const before = Number((await old.as(ids.ana, `select balance_cents from public.wallet_balances where wallet_id = $1`, [w]))[0]!.balance_cents)

    for (const f of files.slice(cut)) await old.db.exec(readMigration(f))

    expect(Number((await old.as(ids.ana, `select balance_cents from public.wallet_balances where wallet_id = $1`, [w]))[0]!.balance_cents)).toBe(before)
    expect((await old.admin(`select count(*)::int as n from public.transactions`))[0]!.n).toBe(2)
    const c = (await old.as(ids.ana, `select public.create_card('Novo', 25, 5, 'private') as id`))[0]!.id
    await old.as(ids.ana, `select public.create_card_purchase($1, 'Primeira', '2025-06-03', 1000)`, [c])
    expect(Number((await old.as(ids.ana, `select balance_cents from public.wallet_balances where wallet_id = $1`, [w]))[0]!.balance_cents)).toBe(before)
    await old.db.close()
  })
})
