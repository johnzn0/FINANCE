import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, ids } from './helpers'

/**
 * Testes do banco (etapa 1): aplicam o shim do Supabase + as migrações reais em um Postgres (PGlite)
 * e exercitam RLS, privilégios, RPCs e saldos como cada papel faria via API.
 */
let db: Awaited<ReturnType<typeof createDb>>['db']
let as: Awaited<ReturnType<typeof createDb>>['as']
let asAnon: Awaited<ReturnType<typeof createDb>>['asAnon']
let admin: Awaited<ReturnType<typeof createDb>>['admin']

beforeAll(async () => {
  const ctx = await createDb()
  ;({ db, as, asAnon, admin } = ctx)
  await ctx.seedUsers()
})

afterAll(async () => {
  await db.close()
})

describe('cadastro', () => {
  it('cria o perfil automaticamente, usando o e-mail como nome quando não há nome', async () => {
    const rows = await admin(`select display_name from public.profiles`)
    expect(rows.map((r) => r.display_name).sort()).toEqual(['Ana', 'Caio', 'Dani', 'beto'])
  })
})

describe('núcleo familiar e convites', () => {
  let familyAna: string
  let familyCaio: string

  it('create_family cria núcleo, administrador e a Conta principal privada', async () => {
    familyAna = (await as(ids.ana, `select public.create_family('  Família Ana ') as id`))[0].id
    familyCaio = (await as(ids.caio, `select public.create_family('Família Caio') as id`))[0].id

    const members = await admin(`select user_id, role from public.family_members where family_id = $1`, [familyAna])
    expect(members).toEqual([{ user_id: ids.ana, role: 'admin' }])

    const wallets = await as(ids.ana, `select name, kind, visibility, owner_id from public.wallets`)
    expect(wallets).toEqual([{ name: 'Conta principal', kind: 'bank_account', visibility: 'private', owner_id: ids.ana }])

    const fam = await as(ids.ana, `select name from public.families`)
    expect(fam).toEqual([{ name: 'Família Ana' }]) // nome sem espaços nas pontas
  })

  it('não deixa criar um segundo núcleo, nem chamar sem login', async () => {
    await expect(as(ids.ana, `select public.create_family('Outra')`)).rejects.toThrow('already_in_family')
    await expect(as('', `select public.create_family('X')`)).rejects.toThrow('not_authenticated')
    await expect(asAnon(`select public.create_family('X')`)).rejects.toThrow(/permission denied/)
  })

  it('só o administrador gera convite', async () => {
    await expect(as(ids.caio, `select public.create_family_invite($1)`, [familyAna])).rejects.toThrow('not_family_admin')
    const c = (await as(ids.ana, `select public.create_family_invite($1) as c`, [familyAna]))[0].c
    expect(c).toMatch(/^[0-9A-F]{12}$/)
  })

  it('aceitar convite entra como integrante, cria Conta principal e só vale uma vez', async () => {
    const c = (await as(ids.ana, `select public.create_family_invite($1) as c`, [familyAna]))[0].c
    // aceita com formatação "bonita" (minúsculas e traços)
    const formatted = c.toLowerCase().replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3')
    const joined = (await as(ids.beto, `select public.accept_family_invite($1) as id`, [formatted]))[0].id
    expect(joined).toBe(familyAna)

    const role = await admin(`select role, can_create_shared_wallets from public.family_members where user_id = $1`, [ids.beto])
    expect(role).toEqual([{ role: 'member', can_create_shared_wallets: false }])
    const w = await as(ids.beto, `select name, owner_id from public.wallets`)
    expect(w).toEqual([{ name: 'Conta principal', owner_id: ids.beto }])

    await expect(as(ids.dani, `select public.accept_family_invite($1)`, [c])).rejects.toThrow('invalid_invite')
    await expect(as(ids.caio, `select public.accept_family_invite($1)`, [c])).rejects.toThrow('already_in_family')
  })

  it('convite expirado ou inexistente retorna o mesmo erro; quem já tem núcleo não entra em outro', async () => {
    const c = (await as(ids.ana, `select public.create_family_invite($1) as c`, [familyAna]))[0].c
    await admin(`update public.family_invites set expires_at = now() - interval '1 minute' where code = $1`, [c])
    await expect(as(ids.dani, `select public.accept_family_invite($1)`, [c])).rejects.toThrow('invalid_invite')
    await expect(as(ids.dani, `select public.accept_family_invite('NAOEXISTE123')`)).rejects.toThrow('invalid_invite')

    const c2 = (await as(ids.ana, `select public.create_family_invite($1) as c`, [familyAna]))[0].c
    await expect(as(ids.caio, `select public.accept_family_invite($1)`, [c2])).rejects.toThrow('already_in_family')
  })

  it('integrante não enxerga convites; administrador enxerga', async () => {
    expect((await as(ids.beto, `select id from public.family_invites`)).length).toBe(0)
    expect((await as(ids.ana, `select id from public.family_invites`)).length).toBeGreaterThan(0)
  })

  it('isolamento entre núcleos: cada um só vê o próprio', async () => {
    expect((await as(ids.caio, `select id from public.families`)).map((r) => r.id)).toEqual([familyCaio])
    expect((await as(ids.caio, `select user_id from public.family_members`)).map((r) => r.user_id)).toEqual([ids.caio])
    const profiles = (await as(ids.caio, `select id from public.profiles`)).map((r) => r.id)
    expect(profiles).toEqual([ids.caio]) // não vê Ana nem Beto
    const anaSees = (await as(ids.ana, `select id from public.profiles`)).map((r) => r.id).sort()
    expect(anaSees).toEqual([ids.ana, ids.beto].sort())
    expect(await as(ids.dani, `select id from public.families`)).toEqual([])
  })
})

describe('privacidade das carteiras', () => {
  it('o administrador NÃO enxerga a carteira privada do integrante (e vice-versa)', async () => {
    const ana = await as(ids.ana, `select owner_id from public.wallets`)
    const beto = await as(ids.beto, `select owner_id from public.wallets`)
    expect(ana.map((r) => r.owner_id)).toEqual([ids.ana])
    expect(beto.map((r) => r.owner_id)).toEqual([ids.beto])
  })

  it('movimentações e saldos de carteira privada também ficam invisíveis ao administrador', async () => {
    const [betoWallet] = await admin(`select id, family_id from public.wallets where owner_id = $1`, [ids.beto])
    await admin(
      `insert into public.transactions (family_id, wallet_id, kind, amount_cents, description, occurred_on, created_by)
       values ($1, $2, 'income', 150000, 'Salário', '2026-12-01', $3)`,
      [betoWallet.family_id, betoWallet.id, ids.beto],
    )
    expect((await as(ids.beto, `select amount_cents from public.transactions`)).length).toBe(1)
    expect((await as(ids.ana, `select amount_cents from public.transactions`)).length).toBe(0)
    expect(await as(ids.ana, `select balance_cents from public.wallet_balances where wallet_id = $1`, [betoWallet.id])).toEqual([])
    const own = await as(ids.beto, `select balance_cents from public.wallet_balances where wallet_id = $1`, [betoWallet.id])
    expect(own.map((r) => Number(r.balance_cents))).toEqual([150000])
  })
})

describe('carteiras compartilhadas e permissões', () => {
  let familyId: string
  let shared: string

  beforeAll(async () => {
    familyId = (await admin(`select family_id from public.family_members where user_id = $1`, [ids.ana]))[0].family_id
  })

  it('integrante sem permissão não cria carteira compartilhada; com permissão, cria', async () => {
    await expect(
      as(ids.beto, `select public.create_wallet($1, 'Casa', 'bank_account', 'shared')`, [familyId]),
    ).rejects.toThrow('cannot_create_shared_wallet')

    // administrador libera a permissão individual do integrante
    const upd = await as(ids.ana, `update public.family_members set can_create_shared_wallets = true where user_id = $1 returning user_id`, [ids.beto])
    expect(upd.length).toBe(1)

    shared = (await as(ids.beto, `select public.create_wallet($1, 'Casa', 'bank_account', 'shared') as id`, [familyId]))[0].id
    const lvl = await as(ids.beto, `select private.wallet_access_level($1) as l`, [shared])
    expect(lvl[0].l).toBe(3) // criador gerencia
  })

  it('carteira compartilhada só aparece para quem foi adicionado, com o nível certo', async () => {
    expect((await as(ids.ana, `select id from public.wallets where id = $1`, [shared])).length).toBe(0) // admin não vê sem ser adicionado
    await admin(`insert into public.wallet_members (wallet_id, family_id, user_id, permission) values ($1, $2, $3, 'view')`, [shared, familyId, ids.ana])
    expect((await as(ids.ana, `select id from public.wallets where id = $1`, [shared])).length).toBe(1)
    expect((await as(ids.ana, `select private.wallet_access_level($1) as l`, [shared]))[0].l).toBe(1)
  })

  it('não dá para adicionar integrante em carteira privada, nem de outro núcleo', async () => {
    const [priv] = await admin(`select id from public.wallets where owner_id = $1`, [ids.ana])
    await expect(
      admin(`insert into public.wallet_members (wallet_id, family_id, user_id) values ($1, $2, $3)`, [priv.id, familyId, ids.beto]),
    ).rejects.toThrow('wallet_not_shared')
    await expect(
      admin(`insert into public.wallet_members (wallet_id, family_id, user_id) values ($1, $2, $3)`, [shared, familyId, ids.caio]),
    ).rejects.toThrow(/violates foreign key/)
  })

  it('nome de carteira repetido é recusado com erro claro', async () => {
    await expect(
      as(ids.beto, `select public.create_wallet($1, ' conta PRINCIPAL ', 'bank_account', 'private')`, [familyId]),
    ).rejects.toThrow('wallet_name_taken')
  })

  it('vale-alimentação é uma carteira independente com saldo próprio', async () => {
    const voucher = (await as(ids.beto, `select public.create_wallet($1, 'Vale-alimentação', 'meal_voucher', 'private') as id`, [familyId]))[0].id
    const [main] = await admin(`select id from public.wallets where owner_id = $1 and kind = 'bank_account'`, [ids.beto])
    const ins = (kind: string, cents: number, wallet: string, extra = '') =>
      admin(
        `insert into public.transactions (family_id, wallet_id, kind, amount_cents, description, occurred_on, created_by ${extra ? ', transfer_group_id' : ''})
         values ($1, $2, $3, $4, 'teste', '2026-12-02', $5 ${extra ? ', gen_random_uuid()' : ''})`,
        [familyId, wallet, kind, cents, ids.beto],
      )
    await ins('income', 60000, voucher)
    await ins('expense', 4500, voucher)
    await ins('expense', 10000, main.id)
    await ins('transfer_out', 20000, main.id, 'x')
    await admin(`update public.transactions set deleted_at = now() where description = 'teste' and amount_cents = 4500`)

    const bal = Object.fromEntries(
      (await as(ids.beto, `select wallet_id, balance_cents from public.wallet_balances`)).map((r) => [r.wallet_id, Number(r.balance_cents)]),
    )
    expect(bal[voucher]).toBe(60000) // despesa excluída não conta
    expect(bal[main.id]).toBe(150000 - 10000 - 20000) // conta principal não mistura com o vale
  })
})

describe('integridade e privilégios', () => {
  let familyId: string
  let walletId: string

  beforeAll(async () => {
    const [w] = await admin(`select id, family_id from public.wallets where owner_id = $1`, [ids.ana])
    familyId = w.family_id
    walletId = w.id
  })

  const insertTx = (over: Record<string, unknown> = {}) => {
    const v = { kind: 'expense', amount_cents: 1000, transfer_group_id: null, wallet_id: walletId, family_id: familyId, ...over }
    return admin(
      `insert into public.transactions (family_id, wallet_id, kind, amount_cents, description, occurred_on, created_by, transfer_group_id)
       values ($1, $2, $3, $4, 'x', '2026-12-03', $5, $6)`,
      [v.family_id, v.wallet_id, v.kind, v.amount_cents, ids.ana, v.transfer_group_id],
    )
  }

  it('valor deve ser positivo e em centavos inteiros', async () => {
    await expect(insertTx({ amount_cents: 0 })).rejects.toThrow(/check constraint/)
    await expect(insertTx({ amount_cents: -5 })).rejects.toThrow(/check constraint/)
  })

  it('transferência exige grupo; movimentação comum não pode ter grupo', async () => {
    await expect(insertTx({ kind: 'transfer_in' })).rejects.toThrow(/check constraint/)
    await expect(insertTx({ kind: 'expense', transfer_group_id: '00000000-0000-4000-8000-0000000000ff' })).rejects.toThrow(/check constraint/)
  })

  it('movimentação não pode misturar carteira de um núcleo com outro', async () => {
    const [other] = await admin(`select id from public.families where id <> $1 limit 1`, [familyId])
    await expect(insertTx({ family_id: other.id })).rejects.toThrow(/violates foreign key/)
  })

  it('nunca há dois administradores no mesmo núcleo', async () => {
    await expect(
      admin(`update public.family_members set role = 'admin' where user_id = $1`, [ids.beto]),
    ).rejects.toThrow(/duplicate key/)
  })

  it('cliente não consegue escrever direto em tabelas sensíveis', async () => {
    await expect(as(ids.ana, `insert into public.wallets (family_id, name, visibility, owner_id, created_by) values ($1, 'Hack', 'private', $2, $2)`, [familyId, ids.ana])).rejects.toThrow(/permission denied/)
    await expect(as(ids.ana, `insert into public.transactions (family_id, wallet_id, kind, amount_cents, description, occurred_on, created_by) values ($1, $2, 'income', 1, 'x', '2026-12-03', $3)`, [familyId, walletId, ids.ana])).rejects.toThrow(/permission denied/)
    await expect(as(ids.ana, `delete from public.transactions`)).rejects.toThrow(/permission denied/)
    await expect(as(ids.ana, `update public.wallets set owner_id = $1`, [ids.beto])).rejects.toThrow(/permission denied/)
    await expect(as(ids.ana, `insert into public.family_members (family_id, user_id) values ($1, $2)`, [familyId, ids.dani])).rejects.toThrow(/permission denied/)
  })

  it('ninguém muda o próprio papel; integrante não mexe em permissões', async () => {
    await expect(as(ids.beto, `update public.family_members set role = 'admin' where user_id = $1`, [ids.beto])).rejects.toThrow(/permission denied/)
    const r = await as(ids.beto, `update public.family_members set can_create_shared_wallets = false returning user_id`)
    expect(r).toEqual([]) // RLS: 0 linhas afetadas
  })

  it('perfil: só edita o próprio nome', async () => {
    expect((await as(ids.beto, `update public.profiles set display_name = 'Beto S.' where id = $1 returning id`, [ids.beto])).length).toBe(1)
    expect(await as(ids.beto, `update public.profiles set display_name = 'Invadido' where id = $1 returning id`, [ids.ana])).toEqual([])
  })

  it('anônimo não lê nada', async () => {
    for (const t of ['profiles', 'families', 'family_members', 'family_invites', 'wallets', 'wallet_members', 'categories', 'transactions', 'wallet_balances']) {
      await expect(asAnon(`select * from public.${t}`)).rejects.toThrow(/permission denied/)
    }
  })

  it('funções privadas não são chamáveis pela API', async () => {
    await expect(asAnon(`select private.is_family_member($1)`, [familyId])).rejects.toThrow(/permission denied/)
    await expect(as(ids.ana, `select private.handle_new_user()`)).rejects.toThrow(/permission denied/)
  })
})
