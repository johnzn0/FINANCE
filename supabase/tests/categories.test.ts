import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, ids, migrationFiles, readMigration } from './helpers'

type Ctx = Awaited<ReturnType<typeof createDb>>
let ctx: Ctx
let familyId: string
let anaMain: string
let betoMain: string
let anaCard: string
const key = () => crypto.randomUUID()

const EXPENSE = ['Mercado', 'Alimentação fora', 'Delivery', 'Transporte', 'Combustível', 'Moradia', 'Água e luz', 'Internet e telefone', 'Saúde', 'Farmácia', 'Educação', 'Lazer', 'Assinaturas', 'Vestuário', 'Cuidados pessoais', 'Pets', 'Presentes', 'Viagem', 'Impostos e taxas', 'Dívidas e juros', 'Outros']
const INCOME = ['Salário', '13º e férias', 'Renda extra', 'Freelance', 'Reembolso', 'Vendas', 'Rendimentos', 'Presentes', 'Outros']

const make = (uid: string, name: string, o: { kind?: string; icon?: string; color?: string; key?: string | null } = {}) =>
  ctx.as(uid, `select public.create_category($1,$2,$3,$4,$5) as id`, [name, o.kind ?? 'expense', o.icon ?? 'tag', o.color ?? 'blue', o.key ?? null]).then((r) => r[0]!.id as string)
const edit = (uid: string, id: string, name: string, o: { kind?: string; icon?: string; color?: string } = {}) =>
  ctx.as(uid, `select public.update_category($1,$2,$3,$4,$5)`, [id, name, o.kind ?? 'expense', o.icon ?? 'tag', o.color ?? 'blue'])
const archive = (uid: string, id: string, on = true) => ctx.as(uid, `select public.set_category_archived($1,$2)`, [id, on])
const get = async (id: string) => (await ctx.admin(`select * from public.categories where id = $1`, [id]))[0]!
const def = async (name: string, kind = 'expense') =>
  (await ctx.admin(`select id from public.categories where family_id = $1 and name = $2 and kind = $3`, [familyId, name, kind]))[0]!.id as string
const spend = (uid: string, wallet: string, cat: string | null, kind = 'expense') =>
  ctx.as(uid, `select public.create_transaction($1,$2,1000,'x','2026-01-10',$3) as id`, [wallet, kind, cat]).then((r) => r[0]!.id as string)
const buy = (cat: string | null, n = 1) =>
  ctx.as(ids.ana, `select public.create_card_purchase($1,'Compra','2026-01-10',6000,$2,$3) as id`, [anaCard, n, cat]).then((r) => r[0]!.id as string)

beforeAll(async () => {
  ctx = await createDb()
  await ctx.seedUsers()
  const { as, admin } = ctx
  familyId = (await as(ids.ana, `select public.create_family('Ana') as id`))[0]!.id
  await as(ids.caio, `select public.create_family('Caio')`)
  const code = (await as(ids.ana, `select public.create_family_invite($1) as c`, [familyId]))[0]!.c
  await as(ids.beto, `select public.accept_family_invite($1)`, [code])
  anaMain = (await admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
  betoMain = (await admin(`select id from public.wallets where owner_id = $1`, [ids.beto]))[0]!.id
  anaCard = (await as(ids.ana, `select public.create_card('Nubank', 25, 5, 'private', null, null, $1) as id`, [anaMain]))[0]!.id
}, 60000)
afterAll(async () => ctx.db.close())

describe('categorias padrão', () => {
  it('núcleo novo recebe exatamente a lista pedida, com ícone e cor', async () => {
    const rows = await ctx.as(ids.ana, `select name, kind, icon, color, system_key, archived_at from public.categories`)
    const names = (k: string) => rows.filter((r) => r.kind === k).map((r) => r.name as string).sort()
    expect(names('expense')).toEqual([...EXPENSE].sort())
    expect(names('income')).toEqual([...INCOME].sort())
    expect(rows.every((r) => r.icon && r.color && r.system_key && r.archived_at === null)).toBe(true)
  })

  it('semear de novo não duplica, nem depois de renomear uma padrão', async () => {
    const pets = await def('Pets')
    await edit(ids.ana, pets, 'Bichos', { icon: 'paw-print' })
    await ctx.admin(`select private.seed_default_categories($1)`, [familyId])
    expect((await ctx.admin(`select count(*)::int as n from public.categories where family_id = $1`, [familyId]))[0]!.n).toBe(30)
    await edit(ids.ana, pets, 'Pets', { icon: 'paw-print' })
  })
})

describe('banco que já existia', () => {
  it('acrescenta sem duplicar, renomeia as equivalentes e não muda nenhum lançamento, compra ou saldo', async () => {
    const files = migrationFiles()
    const cut = files.findIndex((f) => f.includes('000017'))
    expect(cut).toBeGreaterThan(0)
    const old = await createDb(files.slice(0, cut))
    await old.seedUsers()
    const fam = (await old.as(ids.ana, `select public.create_family('Antiga') as id`))[0]!.id
    const w = (await old.admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
    const cat = async (n: string) => (await old.admin(`select id from public.categories where family_id = $1 and name = $2`, [fam, n]))[0]!.id as string
    const [food, other, yields] = [await cat('Alimentação'), await cat('Outras receitas'), await cat('Rendimentos de investimentos')]
    await old.as(ids.ana, `select public.create_transaction($1,'income',5000,'Bico','2026-01-02',$2)`, [w, other])
    await old.as(ids.ana, `select public.create_transaction($1,'expense',900,'Pão','2026-01-03',$2)`, [w, food])
    const card = (await old.as(ids.ana, `select public.create_card('N', 25, 5, 'private') as id`))[0]!.id
    await old.as(ids.ana, `select public.create_card_purchase($1,'Feira','2026-01-10',6000,6,$2)`, [card, food])
    const snap = async () => ({
      t: await old.admin(`select * from public.transactions order by id`),
      p: await old.admin(`select * from public.card_purchases order by id`),
      i: await old.admin(`select * from public.card_installments order by id`),
      b: await old.admin(`select * from public.wallet_balances order by wallet_id`),
    })
    const before = await snap()
    await old.db.exec(readMigration(files[cut]!))
    expect(await snap()).toEqual(before)

    const rows = await old.admin(`select name, kind from public.categories where family_id = $1`, [fam])
    expect(rows.filter((r) => r.kind === 'expense').map((r) => r.name).sort()).toEqual([...EXPENSE, 'Alimentação', 'Contas e serviços'].sort())
    expect(rows.filter((r) => r.kind === 'income').map((r) => r.name).sort()).toEqual([...INCOME].sort())
    expect(await cat('Outros')).toBeTruthy()
    const nameOf = async (id: string) => (await old.admin(`select name from public.categories where id = $1`, [id]))[0]!.name
    expect(await nameOf(other)).toBe('Outros') // mesmo id: o lançamento antigo continua ligado
    expect(await nameOf(yields)).toBe('Rendimentos')
    const ev = await old.admin(`select before->>'name' as b, after->>'name' as a, actor_id from public.category_events order by 1`)
    expect(ev).toEqual([
      { b: 'Outras receitas', a: 'Outros', actor_id: null },
      { b: 'Rendimentos de investimentos', a: 'Rendimentos', actor_id: null },
    ])
    await old.db.close()
  }, 60000)
})

describe('criar', () => {
  it('qualquer integrante cria; nome é aparado; auditoria registra', async () => {
    const id = await make(ids.beto, '  Violão ', { icon: 'music', color: 'violet' })
    expect(await get(id)).toMatchObject({ name: 'Violão', kind: 'expense', icon: 'music', color: 'violet', created_by: ids.beto, system_key: null, family_id: familyId })
    expect(await ctx.as(ids.ana, `select action, actor_id from public.category_events where category_id = $1`, [id])).toEqual([{ action: 'create', actor_id: ids.beto }])
  })

  it('mesmo pedido repetido não cria outra', async () => {
    const k = key()
    const a = await make(ids.ana, 'Cinema', { key: k })
    expect(await make(ids.ana, 'Cinema', { key: k })).toBe(a)
  })

  it('recusa nome repetido (sem diferenciar maiúsculas) e aceita o mesmo nome no outro tipo', async () => {
    await expect(make(ids.ana, 'mercado')).rejects.toThrow('category_name_taken')
    await make(ids.ana, 'Mercado', { kind: 'income' })
  })

  it('valida nome, tipo, ícone e cor', async () => {
    await expect(make(ids.ana, '  ')).rejects.toThrow('category_name_invalid')
    await expect(make(ids.ana, 'x'.repeat(41))).rejects.toThrow('category_name_invalid')
    await expect(make(ids.ana, 'a', { kind: 'transfer' })).rejects.toThrow('category_kind_invalid')
    await expect(make(ids.ana, 'a', { icon: '<svg>' })).rejects.toThrow('category_icon_invalid')
    await expect(make(ids.ana, 'a', { color: 'red' })).rejects.toThrow('category_color_invalid')
    await expect(make(ids.dani, 'a')).rejects.toThrow('not_family_member')
  })
})

describe('editar e permissões', () => {
  it('quem criou e o administrador editam; outro integrante não; outro núcleo recebe "não existe"', async () => {
    const beto = await make(ids.beto, 'Futebol')
    await edit(ids.beto, beto, 'Futebol e society')
    await edit(ids.ana, beto, 'Futebol', { color: 'amber' })
    expect(await get(beto)).toMatchObject({ name: 'Futebol', color: 'amber' })
    const ana = await make(ids.ana, 'Yoga')
    await expect(edit(ids.beto, ana, 'Pilates')).rejects.toThrow('no_category_access')
    await expect(edit(ids.caio, ana, 'Pilates')).rejects.toThrow('category_not_found')
    await expect(edit(ids.ana, key(), 'Pilates')).rejects.toThrow('category_not_found')
  })

  it('padrão: só o administrador edita, e o tipo nunca muda', async () => {
    const id = await def('Viagem')
    await expect(edit(ids.beto, id, 'Viagens')).rejects.toThrow('no_category_access')
    await expect(edit(ids.ana, id, 'Viagem', { kind: 'income' })).rejects.toThrow('category_kind_locked')
    await edit(ids.ana, id, 'Viagens', { icon: 'plane' })
    expect(await get(id)).toMatchObject({ name: 'Viagens', icon: 'plane' })
  })

  it('tipo muda enquanto não foi usada; depois de usada (lançamento ou cartão) trava', async () => {
    const a = await make(ids.ana, 'Tipo A')
    await edit(ids.ana, a, 'Tipo A', { kind: 'income' })
    await edit(ids.ana, a, 'Tipo A', { kind: 'expense' })
    await spend(ids.ana, anaMain, a)
    await expect(edit(ids.ana, a, 'Tipo A', { kind: 'income' })).rejects.toThrow('category_kind_locked')
    const b = await make(ids.ana, 'Tipo B')
    await buy(b)
    await expect(edit(ids.ana, b, 'Tipo B', { kind: 'income' })).rejects.toThrow('category_kind_locked')
  })
})

describe('arquivar', () => {
  it('categoria usada não some: continua no lançamento e na compra, mas não entra em nada novo', async () => {
    const id = await make(ids.ana, 'Aquário')
    const t = await spend(ids.ana, anaMain, id)
    const p = await buy(id, 6)
    await archive(ids.ana, id)
    expect((await get(id)).archived_at).not.toBeNull()
    expect((await ctx.as(ids.ana, `select category_id from public.transactions where id = $1`, [t]))[0]!.category_id).toBe(id)
    expect((await ctx.as(ids.ana, `select distinct category_id from public.card_expense_entries where purchase_id = $1`, [p]))).toEqual([{ category_id: id }])

    await expect(spend(ids.ana, anaMain, id)).rejects.toThrow('category_archived')
    await expect(buy(id)).rejects.toThrow('category_archived')

    // quem já usa a categoria pode ser corrigido sem precisar trocá-la…
    await ctx.as(ids.ana, `select public.update_transaction($1, 1200, 'corrigido', '2026-01-10', $2)`, [t, id])
    await ctx.as(ids.ana, `select public.update_card_purchase($1,'Compra 2','2026-01-10',6000,6,$2)`, [p, id])
    // …mas outro lançamento não pode passar a usá-la
    const other = await spend(ids.ana, anaMain, null)
    await expect(ctx.as(ids.ana, `select public.update_transaction($1, 1000, 'x', '2026-01-10', $2)`, [other, id])).rejects.toThrow('category_archived')

    await archive(ids.ana, id, false)
    await spend(ids.ana, anaMain, id)
    expect((await ctx.admin(`select action from public.category_events where category_id = $1 order by id`, [id])).map((r) => r.action)).toEqual(['create', 'archive', 'restore'])
  })

  it('criar com o nome de uma arquivada pede para restaurar', async () => {
    const id = await make(ids.ana, 'Teatro')
    await archive(ids.ana, id)
    await expect(make(ids.ana, 'teatro')).rejects.toThrow('category_exists_archived')
  })

  it('arquivar duas vezes não repete auditoria; sem permissão é recusado', async () => {
    const id = await make(ids.ana, 'Dança')
    await expect(archive(ids.beto, id)).rejects.toThrow('no_category_access')
    await expect(archive(ids.caio, id)).rejects.toThrow('category_not_found')
    await archive(ids.ana, id)
    await archive(ids.ana, id)
    expect((await ctx.admin(`select count(*)::int as n from public.category_events where category_id = $1 and action = 'archive'`, [id]))[0]!.n).toBe(1)
  })

  it('"Rendimentos" não pode ser arquivada e recebe os proventos mesmo renomeada', async () => {
    const id = await def('Rendimentos', 'income')
    await expect(archive(ids.ana, id)).rejects.toThrow('category_in_system_use')
    await edit(ids.ana, id, 'Proventos', { kind: 'income' })
    const inv = (await ctx.as(ids.ana, `select public.create_investment('FII', 'fii', 'private', null, 'RNDA11') as id`))[0]!.id
    await ctx.as(ids.ana, `select public.record_investment_movement($1,'buy','2026-01-02',100000,10)`, [inv])
    await ctx.as(ids.ana, `select public.record_investment_movement($1,'fii_yield','2026-01-20',500,null,0,0,$2)`, [inv, anaMain])
    expect((await ctx.admin(`select category_id from public.transactions where description = 'Rendimento de FII'`))[0]!.category_id).toBe(id)
  })
})

describe('segurança', () => {
  it('ninguém escreve direto na tabela nem na auditoria; não há como apagar', async () => {
    const id = await def('Lazer')
    for (const sql of [`insert into public.categories (family_id, name, kind) values ('${familyId}','x','expense')`, `update public.categories set name = 'x' where id = '${id}'`, `delete from public.categories where id = '${id}'`, `insert into public.category_events (category_id, family_id, action) values ('${id}','${familyId}','create')`, `delete from public.category_events`]) {
      await expect(ctx.as(ids.ana, sql)).rejects.toThrow(/permission denied/)
    }
  })

  it('outro núcleo não vê categorias nem auditoria; anônimo não vê nem executa nada', async () => {
    expect(await ctx.as(ids.caio, `select 1 from public.categories where family_id = $1`, [familyId])).toEqual([])
    expect(await ctx.as(ids.caio, `select 1 from public.category_events where family_id = $1`, [familyId])).toEqual([])
    await expect(ctx.asAnon(`select 1 from public.categories`)).rejects.toThrow(/permission denied/)
    await expect(ctx.asAnon(`select 1 from public.category_events`)).rejects.toThrow(/permission denied/)
    await expect(ctx.asAnon(`select public.create_category('x','expense','tag','blue')`)).rejects.toThrow(/permission denied/)
    await expect(ctx.asAnon(`select public.update_category($1,'x','expense','tag','blue')`, [key()])).rejects.toThrow(/permission denied/)
    await expect(ctx.asAnon(`select public.set_category_archived($1,true)`, [key()])).rejects.toThrow(/permission denied/)
  })

  it('o integrante usa a categoria do núcleo na própria carteira, sem ver a carteira do outro', async () => {
    const id = await make(ids.ana, 'Escola')
    await spend(ids.beto, betoMain, id)
    expect(await ctx.as(ids.ana, `select 1 from public.transactions where category_id = $1`, [id])).toEqual([])
  })
})
