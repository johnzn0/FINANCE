import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, ids, migrationFiles, readMigration } from './helpers'

/** Migração 16: banco que já tinha cartões sem conta vinculada (o caso real de produção). */
type Ctx = Awaited<ReturnType<typeof createDb>>
let ctx: Ctx
const files = migrationFiles()
const cut = files.findIndex((f) => f.includes('000016'))
const cards: Record<string, string> = {}
let anaMain: string
let before: unknown

const snapshot = async () => ({
  tx: await ctx.admin(`select * from public.transactions order by id`),
  purchases: await ctx.admin(`select * from public.card_purchases order by id`),
  installments: await ctx.admin(`select * from public.card_installments order by id`),
  payments: await ctx.admin(`select * from public.card_invoice_payments order by id`),
  balances: await ctx.admin(`select * from public.wallet_balances order by wallet_id`),
})
const linkOf = async (name: string) =>
  (await ctx.admin(`select default_wallet_id as w from public.cards where id = $1`, [cards[name]]))[0]!.w as string | null

beforeAll(async () => {
  expect(cut).toBeGreaterThan(0)
  ctx = await createDb(files.slice(0, cut))
  await ctx.seedUsers()
  const { as, admin } = ctx
  const fam = (await as(ids.ana, `select public.create_family('Ana') as id`))[0]!.id
  await as(ids.caio, `select public.create_family('Caio')`)
  const code = (await as(ids.ana, `select public.create_family_invite($1) as c`, [fam]))[0]!.c
  await as(ids.beto, `select public.accept_family_invite($1)`, [code])
  anaMain = (await admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
  // Ana: 1 conta bancária + vale + dinheiro → sem ambiguidade. Beto: 2 contas bancárias → ambíguo.
  await as(ids.ana, `select public.create_wallet($1,'Vale','meal_voucher','private')`, [fam])
  const cash = (await as(ids.ana, `select public.create_wallet($1,'Dinheiro','cash','private') as id`, [fam]))[0]!.id
  await as(ids.beto, `select public.create_wallet($1,'Segunda conta','bank_account','private')`, [fam])

  const make = async (uid: string, name: string, vis = 'private', wallet: string | null = null) => {
    cards[name] = (await as(uid, `select public.create_card($1, 25, 5, $2, null, null, $3) as id`, [name, vis, wallet]))[0]!.id
  }
  await make(ids.ana, 'sem conta')
  await make(ids.ana, 'com dinheiro', 'private', cash)
  await make(ids.ana, 'compartilhado', 'shared')
  await make(ids.beto, 'ambiguo')
  await as(ids.ana, `select public.create_card_purchase($1,'TV','2026-03-10',60000,6)`, [cards['sem conta']])
  const inv = (await admin(`select id from public.card_invoices where card_id = $1 order by reference_month limit 1`, [cards['sem conta']]))[0]!.id
  await as(ids.ana, `select public.pay_card_invoice($1, 10000, '2026-04-05', $2)`, [inv, anaMain])
  before = await snapshot()

  await ctx.db.exec(readMigration(files[cut]!))
}, 60000)
afterAll(async () => ctx.db.close())

describe('vincular cartões que não tinham conta', () => {
  it('cartão privado sem conta vai para a única conta bancária do dono', async () => {
    expect(await linkOf('sem conta')).toBe(anaMain)
  })

  it('não adivinha: dono com duas contas, cartão compartilhado e cartão já vinculado ficam como estavam', async () => {
    expect(await linkOf('ambiguo')).toBeNull()
    expect(await linkOf('compartilhado')).toBeNull()
    const [cash] = await ctx.admin(`select id from public.wallets where name = 'Dinheiro'`)
    expect(await linkOf('com dinheiro')).toBe(cash!.id)
  })

  it('nenhum lançamento, compra, parcela, pagamento ou saldo muda', async () => {
    expect(await snapshot()).toEqual(before)
  })

  it('deixa registro na auditoria do cartão', async () => {
    const rows = await ctx.admin(
      `select action, before->>'default_wallet_id' as b, after->>'default_wallet_id' as a, after->>'source' as source
       from public.card_events where card_id = $1 and action = 'update'`, [cards['sem conta']])
    expect(rows).toEqual([{ action: 'update', b: null, a: anaMain, source: 'migration_0016' }])
    expect(await ctx.admin(`select 1 from public.card_events where card_id = $1 and action = 'update'`, [cards['ambiguo']])).toEqual([])
  })

  it('rodar de novo não muda nada', async () => {
    await ctx.db.exec(readMigration(files[cut]!))
    expect((await ctx.admin(`select count(*)::int as n from public.card_events where action = 'update'`))[0]!.n).toBe(1)
  })
})
