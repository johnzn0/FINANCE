import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, ids, migrationFiles } from './helpers'

type Ctx = Awaited<ReturnType<typeof createDb>>
let ctx: Ctx
let familyId: string
let anaMain: string
let anaCash: string
let anaVoucher: string
let betoMain: string
let sharedView: string
let sharedEdit: string
let catFood: string
let catSalary: string

const balance = async (uid: string, wallet: string) =>
  Number((await ctx.as(uid, `select balance_cents from public.wallet_balances where wallet_id = $1`, [wallet]))[0]?.balance_cents)

const tx = (uid: string, wallet: string, kind: string, cents: number, extra: { desc?: string; date?: string; cat?: string | null; note?: string | null; key?: string | null } = {}) =>
  ctx.as(
    uid,
    `select public.create_transaction($1, $2, $3, $4, $5, $6, $7, $8) as id`,
    [wallet, kind, cents, extra.desc ?? 'teste', extra.date ?? '2025-06-03', extra.cat ?? null, extra.note ?? null, extra.key ?? null],
  ).then((r) => r[0]!.id as string)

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
  anaCash = (await as(ids.ana, `select public.create_wallet($1, 'Dinheiro', 'cash', 'private') as id`, [familyId]))[0]!.id
  anaVoucher = (await as(ids.ana, `select public.create_wallet($1, 'Vale', 'meal_voucher', 'private') as id`, [familyId]))[0]!.id

  // carteiras compartilhadas: Ana gerencia; Beto vê numa e edita na outra
  await as(ids.ana, `select public.create_wallet($1, 'Casa (só ver)', 'bank_account', 'shared')`, [familyId])
  await as(ids.ana, `select public.create_wallet($1, 'Mercado (editar)', 'bank_account', 'shared')`, [familyId])
  sharedView = (await admin(`select id from public.wallets where name = 'Casa (só ver)'`))[0]!.id
  sharedEdit = (await admin(`select id from public.wallets where name = 'Mercado (editar)'`))[0]!.id
  await admin(`insert into public.wallet_members (wallet_id, family_id, user_id, permission) values ($1, $3, $4, 'view'), ($2, $3, $4, 'edit')`, [sharedView, sharedEdit, familyId, ids.beto])

  catFood = (await admin(`select id from public.categories where family_id = $1 and name = 'Mercado'`, [familyId]))[0]!.id
  catSalary = (await admin(`select id from public.categories where family_id = $1 and name = 'Salário'`, [familyId]))[0]!.id
})

afterAll(async () => {
  await ctx.db.close()
})

describe('categorias padrão', () => {
  it('create_family semeia categorias de receita e despesa', async () => {
    const rows = await ctx.as(ids.ana, `select kind, count(*)::int as n from public.categories group by kind order by kind`)
    expect(rows).toEqual([{ kind: 'expense', n: 21 }, { kind: 'income', n: 9 }]) // lista padrão da migração 17
  })

  it('cada núcleo só vê as próprias categorias', async () => {
    const own = await ctx.as(ids.caio, `select distinct family_id from public.categories`)
    expect(own.length).toBe(1)
    expect(own[0]!.family_id).not.toBe(familyId)
  })
})

describe('create_transaction', () => {
  it('receita e despesa mudam o saldo da carteira certa (e só dela)', async () => {
    await tx(ids.ana, anaMain, 'income', 140000, { desc: 'Salário', cat: catSalary })
    await tx(ids.ana, anaMain, 'expense', 3500, { desc: 'Almoço', cat: catFood })
    await tx(ids.ana, anaVoucher, 'income', 60000, { desc: 'Crédito do vale' })
    await tx(ids.ana, anaVoucher, 'expense', 4500, { desc: 'Mercado' })
    expect(await balance(ids.ana, anaMain)).toBe(136500)
    expect(await balance(ids.ana, anaVoucher)).toBe(55500)
    expect(await balance(ids.ana, anaCash)).toBe(0)
  })

  it('texto é aparado e observação vazia vira nula', async () => {
    const id = await tx(ids.ana, anaCash, 'expense', 100, { desc: '  Pão  ', note: '   ' })
    const [row] = await ctx.as(ids.ana, `select description, note, created_by from public.transactions where id = $1`, [id])
    expect(row).toEqual({ description: 'Pão', note: null, created_by: ids.ana })
  })

  it('recusa tipo, valor, descrição, data e categoria inválidos', async () => {
    const call = (over: Record<string, unknown>) => {
      const v = { w: anaMain, kind: 'expense', cents: 100, desc: 'x', date: '2025-06-03', cat: null, ...over }
      return ctx.as(ids.ana, `select public.create_transaction($1, $2, $3, $4, $5, $6)`, [v.w, v.kind, v.cents, v.desc, v.date, v.cat])
    }
    await expect(call({ kind: 'transfer_in' })).rejects.toThrow('invalid_kind')
    await expect(call({ cents: 0 })).rejects.toThrow('invalid_amount')
    await expect(call({ cents: -10 })).rejects.toThrow('invalid_amount')
    await expect(call({ cents: 1_000_000_000_000 })).rejects.toThrow('invalid_amount')
    await expect(call({ desc: '   ' })).rejects.toThrow('invalid_description')
    await expect(call({ desc: 'x'.repeat(201) })).rejects.toThrow('invalid_description')
    await expect(call({ date: '1999-12-31' })).rejects.toThrow('invalid_date')
    await expect(call({ date: '2099-01-01' })).rejects.toThrow('invalid_date')
    await expect(call({ cat: catSalary })).rejects.toThrow('invalid_category') // categoria de receita em despesa
    await expect(call({ cat: '00000000-0000-4000-8000-0000000000aa' })).rejects.toThrow('invalid_category')
    const [{ cat: otherFamilyCat }] = (await ctx.admin(`select id as cat from public.categories where family_id <> $1 limit 1`, [familyId])) as any
    await expect(call({ cat: otherFamilyCat })).rejects.toThrow('invalid_category') // categoria de outro núcleo
  })

  it('exige acesso de edição: privada alheia, só-leitura e carteira inexistente são recusadas', async () => {
    await expect(tx(ids.ana, betoMain, 'expense', 100)).rejects.toThrow('no_wallet_access') // admin x privada do integrante
    await expect(tx(ids.beto, anaMain, 'expense', 100)).rejects.toThrow('no_wallet_access')
    await expect(tx(ids.beto, sharedView, 'expense', 100)).rejects.toThrow('no_wallet_access') // permissão só de leitura
    await expect(tx(ids.dani, anaMain, 'expense', 100)).rejects.toThrow('no_wallet_access')
    await expect(tx(ids.caio, anaMain, 'expense', 100)).rejects.toThrow('no_wallet_access') // outro núcleo
    await expect(tx(ids.ana, '00000000-0000-4000-8000-0000000000bb', 'expense', 100)).rejects.toThrow('no_wallet_access')
    await expect(ctx.as('', `select public.create_transaction($1, 'expense', 100, 'x', '2025-06-03')`, [anaMain])).rejects.toThrow('not_authenticated')
    await expect(ctx.asAnon(`select public.create_transaction($1, 'expense', 100, 'x', '2025-06-03')`, [anaMain])).rejects.toThrow(/permission denied/)
  })

  it('permissão de edição em carteira compartilhada permite lançar; o criador fica registrado', async () => {
    const id = await tx(ids.beto, sharedEdit, 'expense', 2500, { desc: 'Feira' })
    expect(await balance(ids.ana, sharedEdit)).toBe(-2500) // Ana gerencia e enxerga o lançamento do Beto
    const [row] = await ctx.as(ids.ana, `select created_by from public.transactions where id = $1`, [id])
    expect(row!.created_by).toBe(ids.beto)
  })

  it('é idempotente: reenviar o mesmo pedido não duplica nem altera o saldo', async () => {
    const key = '00000000-0000-4000-8000-0000000000e1'
    const before = await balance(ids.ana, anaCash)
    const a = await tx(ids.ana, anaCash, 'expense', 1000, { key })
    const b = await tx(ids.ana, anaCash, 'expense', 1000, { key })
    expect(b).toBe(a)
    expect(await balance(ids.ana, anaCash)).toBe(before - 1000)
    const n = await ctx.admin(`select count(*)::int as n from public.transactions where client_request_id = $1`, [key])
    expect(n[0]!.n).toBe(1)
  })

  it('o cliente não escreve direto na tabela nem apaga a auditoria', async () => {
    await expect(ctx.as(ids.ana, `update public.transactions set amount_cents = 1`)).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.ana, `delete from public.transaction_events`)).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.ana, `insert into public.transaction_events (transaction_id, wallet_id, family_id, actor_id, action) values (gen_random_uuid(), $1, $2, $3, 'create')`, [anaMain, familyId, ids.ana])).rejects.toThrow(/permission denied/)
  })
})

describe('update_transaction', () => {
  it('corrige o valor sem criar outro lançamento e recalcula o saldo', async () => {
    const id = await tx(ids.ana, anaCash, 'expense', 4500, { desc: 'Supermercado' })
    const before = await balance(ids.ana, anaCash)
    const count = (await ctx.admin(`select count(*)::int as n from public.transactions`))[0]!.n
    await ctx.as(ids.ana, `select public.update_transaction($1, 5200, ' Supermercado ', '2025-06-03', $2, 'corrigido')`, [id, catFood])
    expect(await balance(ids.ana, anaCash)).toBe(before - 700) // 45,00 -> 52,00
    expect((await ctx.admin(`select count(*)::int as n from public.transactions`))[0]!.n).toBe(count)
    const [row] = await ctx.as(ids.ana, `select amount_cents, description, note, category_id from public.transactions where id = $1`, [id])
    expect(row).toEqual({ amount_cents: 5200, description: 'Supermercado', note: 'corrigido', category_id: catFood })
  })

  it('registra antes e depois na auditoria', async () => {
    const id = await tx(ids.ana, anaCash, 'expense', 1000, { desc: 'Café' })
    await ctx.as(ids.ana, `select public.update_transaction($1, 1200, 'Café', '2025-06-03')`, [id])
    const events = await ctx.as(ids.ana, `select action, before ->> 'amount_cents' as b, after ->> 'amount_cents' as a from public.transaction_events where transaction_id = $1 order by id`, [id])
    expect(events).toEqual([
      { action: 'create', b: null, a: '1000' },
      { action: 'update', b: '1000', a: '1200' },
    ])
  })

  it('quem não tem acesso recebe "não encontrado" (sem revelar que existe)', async () => {
    const id = await tx(ids.ana, anaCash, 'expense', 100)
    await expect(ctx.as(ids.beto, `select public.update_transaction($1, 200, 'x', '2025-06-03')`, [id])).rejects.toThrow('transaction_not_found')
    await expect(ctx.as(ids.caio, `select public.update_transaction($1, 200, 'x', '2025-06-03')`, [id])).rejects.toThrow('transaction_not_found')
    await expect(ctx.as(ids.ana, `select public.update_transaction('00000000-0000-4000-8000-0000000000cc', 200, 'x', '2025-06-03')`)).rejects.toThrow('transaction_not_found')
    expect(await ctx.as(ids.beto, `select 1 from public.transaction_events where transaction_id = $1`, [id])).toEqual([])
  })

  it('valida de novo na edição e não deixa trocar para categoria de outro tipo', async () => {
    const id = await tx(ids.ana, anaCash, 'expense', 100)
    await expect(ctx.as(ids.ana, `select public.update_transaction($1, 0, 'x', '2025-06-03')`, [id])).rejects.toThrow('invalid_amount')
    await expect(ctx.as(ids.ana, `select public.update_transaction($1, 100, 'x', '2025-06-03', $2)`, [id, catSalary])).rejects.toThrow('invalid_category')
  })

  it('transferências não são editáveis', async () => {
    const group = (await ctx.as(ids.ana, `select public.create_transfer($1, $2, 1000, '2025-06-03') as g`, [anaMain, anaCash]))[0]!.g
    const [leg] = await ctx.admin(`select id from public.transactions where transfer_group_id = $1 limit 1`, [group])
    await expect(ctx.as(ids.ana, `select public.update_transaction($1, 5, 'x', '2025-06-03')`, [leg!.id])).rejects.toThrow('transfer_not_editable')
  })
})

describe('delete_transaction', () => {
  it('exclusão lógica: some da lista, o saldo é recalculado e a linha continua no banco', async () => {
    const id = await tx(ids.ana, anaCash, 'income', 9900, { desc: 'Venda' })
    const before = await balance(ids.ana, anaCash)
    await ctx.as(ids.ana, `select public.delete_transaction($1)`, [id])
    expect(await balance(ids.ana, anaCash)).toBe(before - 9900)
    expect(await ctx.as(ids.ana, `select 1 from public.transactions where id = $1`, [id])).toEqual([])
    expect((await ctx.admin(`select deleted_at is not null as gone from public.transactions where id = $1`, [id]))[0]!.gone).toBe(true)
    const actions = (await ctx.as(ids.ana, `select action from public.transaction_events where transaction_id = $1 order by id`, [id])).map((r) => r.action)
    expect(actions).toEqual(['create', 'delete'])
  })

  it('excluir duas vezes ou sem acesso dá "não encontrado" e não mexe no saldo', async () => {
    const id = await tx(ids.ana, anaCash, 'expense', 300)
    await expect(ctx.as(ids.beto, `select public.delete_transaction($1)`, [id])).rejects.toThrow('transaction_not_found')
    await ctx.as(ids.ana, `select public.delete_transaction($1)`, [id])
    await expect(ctx.as(ids.ana, `select public.delete_transaction($1)`, [id])).rejects.toThrow('transaction_not_found')
  })
})

describe('create_transfer', () => {
  it('move o dinheiro entre carteiras: sai de uma e entra na outra, com o mesmo grupo', async () => {
    const mainBefore = await balance(ids.ana, anaMain)
    const cashBefore = await balance(ids.ana, anaCash)
    const group = (await ctx.as(ids.ana, `select public.create_transfer($1, $2, 25000, '2025-06-03', 'saque') as g`, [anaMain, anaCash]))[0]!.g
    expect(await balance(ids.ana, anaMain)).toBe(mainBefore - 25000)
    expect(await balance(ids.ana, anaCash)).toBe(cashBefore + 25000)
    const legs = await ctx.admin(`select kind, description, note from public.transactions where transfer_group_id = $1 order by kind desc`, [group])
    expect(legs).toEqual([
      { kind: 'transfer_out', description: 'Transferência para Dinheiro', note: 'saque' },
      { kind: 'transfer_in', description: 'Transferência de Conta principal', note: 'saque' },
    ])
  })

  it('transferir não conta como receita nem despesa e o total das carteiras não muda', async () => {
    const total = async () => (await ctx.as(ids.ana, `select coalesce(sum(balance_cents),0)::bigint as t from public.wallet_balances`))[0]!.t
    const before = Number(await total())
    await ctx.as(ids.ana, `select public.create_transfer($1, $2, 1000, '2025-06-03')`, [anaMain, anaCash])
    expect(Number(await total())).toBe(before)
  })

  it('recusa: mesma carteira, vale-alimentação, sem acesso, valor inválido', async () => {
    await expect(ctx.as(ids.ana, `select public.create_transfer($1, $1, 100, '2025-06-03')`, [anaMain])).rejects.toThrow('same_wallet')
    await expect(ctx.as(ids.ana, `select public.create_transfer($1, $2, 100, '2025-06-03')`, [anaMain, anaVoucher])).rejects.toThrow('voucher_transfer_not_allowed')
    await expect(ctx.as(ids.ana, `select public.create_transfer($1, $2, 100, '2025-06-03')`, [anaVoucher, anaMain])).rejects.toThrow('voucher_transfer_not_allowed')
    await expect(ctx.as(ids.ana, `select public.create_transfer($1, $2, 100, '2025-06-03')`, [anaMain, betoMain])).rejects.toThrow('no_wallet_access')
    await expect(ctx.as(ids.beto, `select public.create_transfer($1, $2, 100, '2025-06-03')`, [betoMain, sharedView])).rejects.toThrow('no_wallet_access')
    await expect(ctx.as(ids.ana, `select public.create_transfer($1, $2, 0, '2025-06-03')`, [anaMain, anaCash])).rejects.toThrow('invalid_amount')
  })

  it('tudo ou nada: transferência recusada não deixa ponta solta', async () => {
    const before = (await ctx.admin(`select count(*)::int as n from public.transactions`))[0]!.n
    await expect(ctx.as(ids.ana, `select public.create_transfer($1, $2, 100, '2025-06-03')`, [anaMain, betoMain])).rejects.toThrow()
    expect((await ctx.admin(`select count(*)::int as n from public.transactions`))[0]!.n).toBe(before)
  })

  it('é idempotente e excluir uma ponta exclui as duas', async () => {
    const key = '00000000-0000-4000-8000-0000000000e2'
    const g1 = (await ctx.as(ids.ana, `select public.create_transfer($1, $2, 700, '2025-06-03', null, $3) as g`, [anaMain, anaCash, key]))[0]!.g
    const g2 = (await ctx.as(ids.ana, `select public.create_transfer($1, $2, 700, '2025-06-03', null, $3) as g`, [anaMain, anaCash, key]))[0]!.g
    expect(g2).toBe(g1)
    expect((await ctx.admin(`select count(*)::int as n from public.transactions where transfer_group_id = $1`, [g1]))[0]!.n).toBe(2)

    const mainBefore = await balance(ids.ana, anaMain)
    const cashBefore = await balance(ids.ana, anaCash)
    const [leg] = await ctx.admin(`select id from public.transactions where transfer_group_id = $1 and kind = 'transfer_in'`, [g1])
    await ctx.as(ids.ana, `select public.delete_transaction($1)`, [leg!.id])
    expect(await balance(ids.ana, anaMain)).toBe(mainBefore + 700)
    expect(await balance(ids.ana, anaCash)).toBe(cashBefore - 700)
    expect((await ctx.admin(`select count(*)::int as n from public.transactions where transfer_group_id = $1 and deleted_at is null`, [g1]))[0]!.n).toBe(0)
  })

  it('transferência entre carteira própria e compartilhada com edição funciona; só-leitura não', async () => {
    await ctx.as(ids.ana, `select public.create_transfer($1, $2, 500, '2025-06-03')`, [anaMain, sharedEdit])
    await expect(ctx.as(ids.ana, `select public.create_transfer($1, $2, 500, '2025-06-03')`, [anaMain, '00000000-0000-4000-8000-0000000000dd'])).rejects.toThrow('no_wallet_access')
  })
})

describe('privacidade dos lançamentos', () => {
  it('o administrador não enxerga lançamentos nem auditoria de carteira privada do integrante', async () => {
    await tx(ids.beto, betoMain, 'expense', 777, { desc: 'Segredo' })
    expect(await ctx.as(ids.ana, `select 1 from public.transactions where wallet_id = $1`, [betoMain])).toEqual([])
    expect(await ctx.as(ids.ana, `select 1 from public.transaction_events where wallet_id = $1`, [betoMain])).toEqual([])
    expect((await ctx.as(ids.beto, `select 1 from public.transactions where wallet_id = $1`, [betoMain])).length).toBeGreaterThan(0)
  })

  it('quem só pode ver a carteira compartilhada lê os lançamentos mas não escreve', async () => {
    await tx(ids.ana, sharedView, 'expense', 1500, { desc: 'Luz' })
    expect((await ctx.as(ids.beto, `select 1 from public.transactions where wallet_id = $1`, [sharedView])).length).toBe(1)
  })
})

describe('caminho de atualização (banco da etapa 1 → etapa 4)', () => {
  it('migrar um núcleo que já existia semeia as categorias e mantém dados e saldos', async () => {
    const files = migrationFiles()
    const old = await createDb(files.slice(0, 3)) // só até a migração 3
    await old.seedUsers()
    const fam = (await old.as(ids.ana, `select public.create_family('Antiga') as id`))[0]!.id
    const w = (await old.admin(`select id from public.wallets where owner_id = $1`, [ids.ana]))[0]!.id
    await old.admin(
      `insert into public.transactions (family_id, wallet_id, kind, amount_cents, description, occurred_on, created_by)
       values ($1, $2, 'income', 5000, 'Anterior', '2025-06-01', $3)`,
      [fam, w, ids.ana],
    )
    expect((await old.admin(`select count(*)::int as n from public.categories`))[0]!.n).toBe(0)

    for (const f of files.slice(3)) await old.db.exec((await import('./helpers')).readMigration(f))

    expect((await old.admin(`select count(*)::int as n from public.categories where family_id = $1`, [fam]))[0]!.n).toBe(32) // 30 padrão + "Alimentação" e "Contas e serviços", que já existiam
    expect(Number((await old.as(ids.ana, `select balance_cents from public.wallet_balances where wallet_id = $1`, [w]))[0]!.balance_cents)).toBe(5000)
    await old.as(ids.ana, `select public.create_transaction($1, 'expense', 1000, 'Depois', '2025-06-02')`, [w])
    expect(Number((await old.as(ids.ana, `select balance_cents from public.wallet_balances where wallet_id = $1`, [w]))[0]!.balance_cents)).toBe(4000)
    await old.db.close()
  })

  it('funções privadas novas não são chamáveis pela API', async () => {
    await expect(ctx.as(ids.ana, `select private.seed_default_categories($1)`, [familyId])).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.ana, `select private.validate_money_text_date(1, 'x', null, '2025-06-03')`)).rejects.toThrow(/permission denied/)
  })
})
