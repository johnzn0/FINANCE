import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDb, ids, migrationFiles, readMigration } from './helpers'

type Ctx = Awaited<ReturnType<typeof createDb>>
let ctx: Ctx
let familyId: string
let anaMain: string
let seq = 0

const today = async (tz = 'America/Sao_Paulo') => (await ctx.admin(`select (now() at time zone $1)::date::text as d`, [tz]))[0]!.d as string

/** Cartão com uma fatura de R$ 100,00 que fecha e vence a `closing` e `due` dias de hoje. */
async function cardDue(uid: string, due: number, o: { closing?: number; shared?: boolean; base?: string } = {}) {
  const base = o.base ?? (await today())
  const card = (await ctx.as(uid, `select public.create_card($1,25,5,$2) as id`, [`Cartão ${++seq}`, o.shared ? 'shared' : 'private']))[0]!.id as string
  await ctx.as(uid, `select public.create_card_purchase($1,'Compra','2026-01-10',10000,1)`, [card])
  const invoice = (await ctx.admin(
    `update public.card_invoices set due_on = $2::date + $3::int, closing_on = $2::date + $4::int,
            reference_month = date_trunc('month', $2::date + $3::int)::date
     where card_id = $1 returning id`,
    [card, base, due, o.closing ?? due - 10],
  ))[0]!.id as string
  return { card, invoice }
}
const refresh = (uid: string) => ctx.as(uid, `select public.refresh_notifications()`)
const feed = (uid: string, card?: string) =>
  ctx.as(
    uid,
    `select id, kind, notice_on::text as notice_on, reference_on::text as reference_on, is_unread, card_name, due_cents::int as due, status
     from public.notification_feed where $1::uuid is null or card_id = $1 order by created_at, kind`,
    [card ?? null],
  )
const kinds = async (uid: string, card: string) => (await feed(uid, card)).map((r) => r.kind as string)
const prefs = async (uid: string) => {
  const { invoice_closing, invoice_due, invoice_due_days, invoice_overdue } = (await ctx.as(uid, `select * from public.get_notification_preferences()`))[0]!
  return { invoice_closing, invoice_due, invoice_due_days, invoice_overdue }
}
const save = (uid: string, closing: boolean | null, due: boolean | null, days: number | null, overdue: boolean | null) =>
  ctx.as(uid, `select public.save_notification_preferences($1,$2,$3,$4)`, [closing, due, days, overdue])
const read = (uid: string, list: string[]) => ctx.as(uid, `select public.mark_notifications_read($1::uuid[])`, [list])

beforeAll(async () => {
  ctx = await createDb()
  await ctx.seedUsers()
  familyId = (await ctx.as(ids.ana, `select public.create_family('Ana') as id`))[0]!.id
  await ctx.as(ids.caio, `select public.create_family('Caio')`)
  const code = (await ctx.as(ids.ana, `select public.create_family_invite($1) as c`, [familyId]))[0]!.c
  await ctx.as(ids.beto, `select public.accept_family_invite($1)`, [code])
  anaMain = (await ctx.admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
}, 60000)
afterAll(async () => ctx.db.close())
beforeEach(async () => {
  await ctx.admin(`delete from public.notifications`)
  await ctx.admin(`delete from public.notification_preferences`)
})

describe('quando cada aviso de fatura aparece', () => {
  // [dias até o vencimento, dias até o fechamento, avisos esperados]
  const cases: Array<[string, number, number, string[]]> = [
    ['fecha em 2 dias', 12, 2, []],
    ['fecha amanhã', 11, 1, ['invoice_closing']],
    ['fecha hoje', 10, 0, []],
    ['vence em 4 dias', 4, -6, []],
    ['vence em 3 dias', 3, -7, ['invoice_due_soon']],
    ['vence amanhã (o app ficou dias sem abrir)', 1, -9, ['invoice_due_soon']],
    ['vence em 3 dias, mas ainda não fechou', 3, 2, []],
    ['vence hoje', 0, -10, ['invoice_due_today']],
    ['venceu ontem', -1, -11, ['invoice_overdue']],
    ['venceu há 6 dias', -6, -16, ['invoice_overdue']],
    ['venceu há 7 dias', -7, -17, ['invoice_overdue_week']],
    ['venceu há 30 dias', -30, -40, ['invoice_overdue_week']],
    ['venceu há 31 dias', -31, -41, []],
  ]
  it.each(cases)('%s', async (_name, due, closing, expected) => {
    const { card } = await cardDue(ids.ana, due, { closing })
    await refresh(ids.ana)
    expect(await kinds(ids.ana, card)).toEqual(expected)
  })

  it('guarda o dia do aviso e a data de referência; nome e valor vêm do cartão na hora da leitura', async () => {
    const { card } = await cardDue(ids.ana, -1)
    await refresh(ids.ana)
    await ctx.admin(`update public.cards set name = 'Cartão novo nome' where id = $1`, [card])
    const [row] = await feed(ids.ana, card)
    expect(row).toMatchObject({ kind: 'invoice_overdue', notice_on: await today(), is_unread: true, card_name: 'Cartão novo nome', due: 10000 })
    const cols = await ctx.admin(`select column_name as c from information_schema.columns where table_schema = 'public' and table_name = 'notifications'`)
    expect(cols.map((c) => c.c).filter((c) => /cents|name|amount|title/.test(c))).toEqual([])
  })

  it('usa o dia do núcleo, não o do servidor', async () => {
    const caioFamily = (await ctx.admin(`select family_id from public.family_members where user_id = $1`, [ids.caio]))[0]!.family_id
    await ctx.admin(`update public.families set timezone = 'Pacific/Kiritimati' where id = $1`, [caioFamily]) // UTC+14
    const ahead = await cardDue(ids.caio, 0, { base: await today('Pacific/Kiritimati') })
    await refresh(ids.caio)
    expect(await kinds(ids.caio, ahead.card)).toEqual(['invoice_due_today'])
    await ctx.admin(`update public.families set timezone = 'Pacific/Pago_Pago' where id = $1`, [caioFamily]) // UTC−11
    const behind = await cardDue(ids.caio, 0, { base: await today('Pacific/Pago_Pago') })
    await refresh(ids.caio)
    expect(await kinds(ids.caio, behind.card)).toEqual(['invoice_due_today'])
  })
})

describe('sem repetição e sem aviso velho', () => {
  it('atualizar várias vezes não repete, nem depois de lido', async () => {
    const { card } = await cardDue(ids.ana, 0)
    await refresh(ids.ana)
    await refresh(ids.ana)
    const [first] = await feed(ids.ana, card)
    await read(ids.ana, [first!.id])
    await refresh(ids.ana)
    const rows = await feed(ids.ana, card)
    expect(rows.map((r) => [r.id, r.is_unread])).toEqual([[first!.id, false]])
  })

  it('se o vencimento muda, o aviso antigo some e o novo aparece', async () => {
    const { card, invoice } = await cardDue(ids.ana, 0)
    await refresh(ids.ana)
    const base = await today()
    await ctx.admin(
      `update public.card_invoices set due_on = $2::date - 1, reference_month = date_trunc('month', $2::date - 1)::date where id = $1`,
      [invoice, base],
    )
    expect(await kinds(ids.ana, card)).toEqual([])
    await refresh(ids.ana)
    expect(await kinds(ids.ana, card)).toEqual(['invoice_overdue'])
  })

  it('fatura paga não gera aviso; pagar tira o destaque do que já existia', async () => {
    const paid = await cardDue(ids.ana, 0)
    const pay = (invoice: string, cents: number) =>
      ctx.as(ids.ana, `select public.pay_card_invoice($1,$2,$3::date,$4)`, [invoice, cents, '2026-01-20', anaMain])
    await pay(paid.invoice, 10000)
    await refresh(ids.ana)
    expect(await kinds(ids.ana, paid.card)).toEqual([])

    const later = await cardDue(ids.ana, -1)
    await refresh(ids.ana)
    await pay(later.invoice, 4000)
    expect((await feed(ids.ana, later.card))[0]).toMatchObject({ is_unread: true, due: 6000 })
    await pay(later.invoice, 6000)
    expect((await feed(ids.ana, later.card))[0]).toMatchObject({ is_unread: false, due: 0, status: 'paid' })
  })

  it('fatura sem valor não gera aviso', async () => {
    const { card } = await cardDue(ids.ana, 0)
    const purchase = (await ctx.admin(`select id from public.card_purchases where card_id = $1`, [card]))[0]!.id
    await ctx.as(ids.ana, `select public.delete_card_purchase($1)`, [purchase])
    await refresh(ids.ana)
    expect(await kinds(ids.ana, card)).toEqual([])
  })

  it('não cria nem altera lançamento, fatura ou saldo', async () => {
    await cardDue(ids.ana, 0)
    const snapshot = () => ctx.admin(
      `select (select count(*) from public.transactions)::int as t, (select count(*) from public.card_invoice_payments)::int as p,
              (select md5(string_agg(i::text, '|' order by i.id)) from public.card_invoices i) as i,
              (select md5(string_agg(b::text, '|' order by b.wallet_id)) from public.wallet_balances b) as b`)
    const before = await snapshot()
    await refresh(ids.ana)
    expect(await snapshot()).toEqual(before)
  })
})

describe('preferências', () => {
  it('começa com tudo ligado e 3 dias de antecedência', async () => {
    expect(await prefs(ids.ana)).toEqual({ invoice_closing: true, invoice_due: true, invoice_due_days: 3, invoice_overdue: true })
  })

  it('cada pessoa tem as suas, e salvar de novo substitui', async () => {
    await save(ids.ana, false, true, 5, false)
    await save(ids.ana, false, true, 1, true)
    expect(await prefs(ids.ana)).toEqual({ invoice_closing: false, invoice_due: true, invoice_due_days: 1, invoice_overdue: true })
    expect((await prefs(ids.beto)).invoice_closing).toBe(true)
  })

  it('tipo desligado não gera aviso; a antecedência escolhida vale', async () => {
    const closing = await cardDue(ids.ana, 11, { closing: 1 })
    const soon = await cardDue(ids.ana, 5)
    const now = await cardDue(ids.ana, 0)
    const late = await cardDue(ids.ana, -1)
    await save(ids.ana, false, false, 5, false)
    await refresh(ids.ana)
    expect((await feed(ids.ana)).length).toBe(0)
    await save(ids.ana, true, true, 5, true)
    await refresh(ids.ana)
    expect(await kinds(ids.ana, closing.card)).toEqual(['invoice_closing'])
    expect(await kinds(ids.ana, soon.card)).toEqual(['invoice_due_soon'])
    expect(await kinds(ids.ana, now.card)).toEqual(['invoice_due_today'])
    expect(await kinds(ids.ana, late.card)).toEqual(['invoice_overdue'])
  })

  it('recusa antecedência fora da lista e campo vazio', async () => {
    for (const days of [0, 2, 7, -1, null]) await expect(save(ids.ana, true, true, days, true)).rejects.toThrow('notification_preferences_invalid')
    await expect(save(ids.ana, null, true, 3, true)).rejects.toThrow('notification_preferences_invalid')
  })
})

describe('privacidade', () => {
  it('cartão privado: só o dono recebe; nem o administrador', async () => {
    const { card } = await cardDue(ids.beto, -1)
    for (const uid of [ids.ana, ids.beto, ids.caio]) await refresh(uid)
    expect(await kinds(ids.beto, card)).toEqual(['invoice_overdue'])
    expect(await kinds(ids.ana, card)).toEqual([])
    expect(await kinds(ids.caio, card)).toEqual([])
    const owners = await ctx.admin(`select n.user_id from public.notifications n join public.card_invoices i on i.id = n.invoice_id where i.card_id = $1`, [card])
    expect(owners.map((o) => o.user_id)).toEqual([ids.beto])
  })

  it('cartão compartilhado: recebe quem participa, e quem sai deixa de ver', async () => {
    const { card } = await cardDue(ids.ana, -1, { shared: true })
    await refresh(ids.beto)
    expect(await kinds(ids.beto, card)).toEqual([])
    await ctx.as(ids.ana, `select public.set_card_member($1,$2,'view')`, [card, ids.beto])
    await refresh(ids.beto)
    expect(await kinds(ids.beto, card)).toEqual(['invoice_overdue'])
    await ctx.as(ids.ana, `select public.remove_card_member($1,$2)`, [card, ids.beto])
    expect(await kinds(ids.beto, card)).toEqual([])
  })

  it('cartão compartilhado: a central mostra só o aviso de quem consulta, não o dos outros participantes', async () => {
    const { card } = await cardDue(ids.ana, -1, { shared: true })
    await ctx.as(ids.ana, `select public.set_card_member($1,$2,'edit')`, [card, ids.beto])
    await refresh(ids.ana)
    await refresh(ids.beto)
    const [ana, beto] = [await feed(ids.ana, card), await feed(ids.beto, card)]
    expect([ana.length, beto.length]).toEqual([1, 1])
    expect(ana[0]!.id).not.toBe(beto[0]!.id)
    await read(ids.ana, [ana[0]!.id])
    expect((await feed(ids.beto, card))[0]!.is_unread).toBe(true)
  })

  it('ninguém lê os avisos ou as preferências de outra pessoa', async () => {
    await cardDue(ids.beto, -1)
    await refresh(ids.beto)
    await save(ids.beto, false, true, 5, true)
    expect((await ctx.admin(`select 1 from public.notifications where user_id = $1`, [ids.beto])).length).toBeGreaterThan(0)
    for (const uid of [ids.ana, ids.caio, ids.dani]) {
      expect(await ctx.as(uid, `select 1 from public.notifications where user_id = $1`, [ids.beto])).toEqual([])
      expect(await ctx.as(uid, `select 1 from public.notification_preferences where user_id = $1`, [ids.beto])).toEqual([])
    }
  })

  it('marcar como lido só vale para os próprios, sem revelar se o aviso existe', async () => {
    const { card } = await cardDue(ids.beto, -1)
    await refresh(ids.beto)
    const [n] = await feed(ids.beto, card)
    await expect(read(ids.ana, [n!.id])).resolves.toBeDefined()
    await expect(read(ids.ana, [crypto.randomUUID()])).resolves.toBeDefined()
    expect((await feed(ids.beto, card))[0]!.is_unread).toBe(true)
    await read(ids.beto, [n!.id])
    expect((await feed(ids.beto, card))[0]!.is_unread).toBe(false)
  })

  it('quem ainda não tem núcleo não recebe nada nem dá erro', async () => {
    await refresh(ids.dani)
    expect(await feed(ids.dani)).toEqual([])
  })
})

describe('superfície de acesso', () => {
  const rpcs = [
    `select public.refresh_notifications()`,
    `select public.get_notification_preferences()`,
    `select public.save_notification_preferences(true,true,3,true)`,
    `select public.mark_notifications_read('{}'::uuid[])`,
  ]
  it('anônimo não lê nem executa nada', async () => {
    for (const t of ['notifications', 'notification_preferences', 'notification_feed'])
      await expect(ctx.asAnon(`select * from public.${t}`)).rejects.toThrow(/permission denied/)
    for (const sql of rpcs) await expect(ctx.asAnon(sql)).rejects.toThrow(/permission denied/)
  })

  it('sem sessão, as funções recusam', async () => {
    for (const sql of rpcs) await expect(ctx.as('', sql)).rejects.toThrow('not_authenticated')
  })

  it('ninguém escreve direto nas tabelas', async () => {
    await cardDue(ids.ana, -1)
    await refresh(ids.ana)
    await prefs(ids.ana)
    for (const sql of [
      `insert into public.notifications (user_id, kind, invoice_id, reference_on, notice_on) select user_id, 'invoice_closing', invoice_id, reference_on, notice_on from public.notifications`,
      `update public.notifications set read_at = now()`,
      `delete from public.notifications`,
      `insert into public.notification_preferences (user_id) values ('${ids.beto}')`,
      `update public.notification_preferences set invoice_due = false`,
      `delete from public.notification_preferences`,
    ]) await expect(ctx.as(ids.ana, sql)).rejects.toThrow(/permission denied/)
  })

  it('tabelas com RLS, view com security_invoker e funções com search_path fixo', async () => {
    const rls = await ctx.admin(`select relname, relrowsecurity from pg_class where relname in ('notifications','notification_preferences') order by relname`)
    expect(rls.map((r) => r.relrowsecurity)).toEqual([true, true])
    const view = await ctx.admin(`select reloptions from pg_class where relname = 'notification_feed'`)
    expect(view[0]!.reloptions).toContain('security_invoker=true')
    const fns = await ctx.admin(
      `select p.proname, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public','private') and p.proname like '%notification%'`)
    expect(fns.length).toBeGreaterThanOrEqual(5)
    expect(fns.every((f) => f.prosecdef && (f.proconfig as string[]).includes('search_path=""'))).toBe(true)
  })

  it('a função interna não é chamável pelo app', async () => {
    await expect(ctx.as(ids.ana, `select private.ensure_notification_preferences()`)).rejects.toThrow(/permission denied/)
  })
})

describe('atualizar um banco em uso', () => {
  it('a migração 18 não muda nenhuma linha das tabelas existentes, e os avisos passam a funcionar', async () => {
    const files = migrationFiles()
    const cut = files.findIndex((f) => f.includes('000018'))
    const old = await createDb(files.slice(0, cut))
    await old.seedUsers()
    await old.as(ids.ana, `select public.create_family('Ana')`)
    const wallet = (await old.admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
    await old.as(ids.ana, `select public.create_transaction($1,'income',50000,'Salário','2026-01-05',null)`, [wallet])
    const card = (await old.as(ids.ana, `select public.create_card('Nubank',25,5,'private') as id`))[0]!.id
    await old.as(ids.ana, `select public.create_card_purchase($1,'Compra','2026-01-10',10000,2)`, [card])

    const tables = (await old.admin(
      `select c.oid::regclass::text as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public','private') and c.relkind = 'r' order by 1`)).map((r) => r.t as string)
    expect(tables).toEqual(expect.arrayContaining(['transactions', 'card_invoices', 'wallets'].map((t) => expect.stringContaining(t))))
    const snapshot = async () => {
      const out: Record<string, unknown> = {}
      for (const t of tables) out[t] = await old.admin(`select x::text as x from ${t} x order by 1`)
      out.balances = await old.admin(`select x::text as x from public.wallet_balances x order by 1`)
      return out
    }
    const before = await snapshot()
    await old.db.exec(readMigration(files[cut]!))
    expect(await snapshot()).toEqual(before)

    await old.admin(
      `update public.card_invoices set due_on = d, closing_on = d - 10, reference_month = date_trunc('month', d)::date
       from (select (now() at time zone 'America/Sao_Paulo')::date as d) x
       where id = (select id from public.card_invoices order by due_on limit 1)`)
    await old.as(ids.ana, `select public.refresh_notifications()`)
    expect((await old.as(ids.ana, `select kind from public.notification_feed where kind = 'invoice_due_today'`)).length).toBe(1)
    await old.db.close()
  }, 60000)
})
