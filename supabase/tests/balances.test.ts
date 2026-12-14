import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, ids, migrationFiles, readMigration } from './helpers'

type Ctx = Awaited<ReturnType<typeof createDb>>
let ctx: Ctx
let wallet: string

const bal = async () =>
  (await ctx.as(ids.ana, `select balance_cents, scheduled_cents from public.wallet_balances where wallet_id = $1`, [wallet]))[0]!
const num = (r: Record<string, unknown>) => ({ balance: Number(r.balance_cents), scheduled: Number(r.scheduled_cents) })
const addDays = async (n: number) => (await ctx.admin(`select ((now() at time zone 'America/Sao_Paulo')::date + $1::int)::text as d`, [n]))[0]!.d as string
const tx = (kind: string, cents: number, date: string) =>
  ctx.as(ids.ana, `select public.create_transaction($1, $2, $3, 'teste', $4)`, [wallet, kind, cents, date])

beforeAll(async () => {
  ctx = await createDb()
  await ctx.seedUsers()
  await ctx.as(ids.ana, `select public.create_family('Família')`)
  wallet = (await ctx.admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
})
afterAll(async () => ctx.db.close())

describe('saldo só até "hoje" (migração 5)', () => {
  it('lançamento de hoje e do passado entram no saldo; futuro fica como agendado', async () => {
    await tx('income', 100000, await addDays(-10))
    await tx('expense', 2000, await addDays(0))
    await tx('expense', 30000, await addDays(5)) // aluguel agendado
    await tx('income', 5000, await addDays(20)) // provento agendado
    expect(num(await bal())).toEqual({ balance: 98000, scheduled: -25000 })
  })

  it('excluir ou corrigir o futuro altera só o agendado', async () => {
    const [future] = await ctx.admin(`select id from public.transactions where wallet_id = $1 and amount_cents = 30000`, [wallet])
    await ctx.as(ids.ana, `select public.delete_transaction($1)`, [future!.id])
    expect(num(await bal())).toEqual({ balance: 98000, scheduled: 5000 })
  })

  it('o corte usa o fuso do núcleo, não o do servidor', async () => {
    // Pacífico/Kiritimati (UTC+14) e Pago Pago (UTC−11) estão 25h separados: a data "de hoje" difere.
    const kiritimati = (await ctx.admin(`select (now() at time zone 'Pacific/Kiritimati')::date::text as d`))[0]!.d as string
    const fam = (await ctx.admin(`select id from public.families limit 1`))[0]!.id
    const probe = (await ctx.as(ids.ana, `select public.create_wallet($1, 'Fuso', 'cash', 'private') as id`, [fam]))[0]!.id
    await ctx.as(ids.ana, `select public.create_transaction($1, 'income', 7000, 'fuso', $2)`, [probe, kiritimati])

    const read = async () => num((await ctx.as(ids.ana, `select balance_cents, scheduled_cents from public.wallet_balances where wallet_id = $1`, [probe]))[0]!)
    await ctx.admin(`update public.families set timezone = 'Pacific/Kiritimati'`)
    expect(await read()).toEqual({ balance: 7000, scheduled: 0 }) // já é "hoje" lá
    await ctx.admin(`update public.families set timezone = 'Pacific/Pago_Pago'`)
    expect(await read()).toEqual({ balance: 0, scheduled: 7000 }) // ainda é "amanhã" aqui
    await ctx.admin(`update public.families set timezone = 'America/Sao_Paulo'`)
  })

  it('o cliente não consegue mudar o fuso do núcleo', async () => {
    await expect(ctx.as(ids.ana, `update public.families set timezone = 'UTC'`)).rejects.toThrow(/permission denied/)
  })
})

describe('atualização do banco da etapa 2 para o módulo de investimentos', () => {
  it('saldos de um banco antigo continuam iguais depois das migrações 5–10', async () => {
    const files = migrationFiles()
    const cut = files.findIndex((f) => f.includes('0005'))
    const old = await createDb(files.slice(0, cut))
    await old.seedUsers()
    const fam = (await old.as(ids.ana, `select public.create_family('Antiga') as id`))[0]!.id
    const w = (await old.admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
    await old.as(ids.ana, `select public.create_transaction($1, 'income', 50000, 'Salário', '2025-06-01')`, [w])
    await old.as(ids.ana, `select public.create_transaction($1, 'expense', 12345, 'Mercado', '2025-06-02')`, [w])
    const before = Number((await old.as(ids.ana, `select balance_cents from public.wallet_balances where wallet_id = $1`, [w]))[0]!.balance_cents)

    for (const f of files.slice(cut)) await old.db.exec(readMigration(f))

    const after = (await old.as(ids.ana, `select balance_cents, scheduled_cents from public.wallet_balances where wallet_id = $1`, [w]))[0]!
    expect(Number(after.balance_cents)).toBe(before)
    expect(Number(after.scheduled_cents)).toBe(0)
    expect((await old.admin(`select count(*)::int as n from public.categories where family_id = $1 and name = 'Rendimentos de investimentos'`, [fam]))[0]!.n).toBe(1)
    await old.db.close()
  })
})
