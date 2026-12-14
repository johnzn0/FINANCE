import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, ids } from './helpers'

type Ctx = Awaited<ReturnType<typeof createDb>>
let ctx: Ctx
let familyId: string
let anaMain: string
let anaVoucher: string
let betoMain: string

const D = { d1: '2025-06-01', d5: '2025-06-05', d10: '2025-06-10', d15: '2025-06-15', d20: '2025-06-20', d25: '2025-06-25' }
const today = async (n = 0) => (await ctx.admin(`select ((now() at time zone 'America/Sao_Paulo')::date + $1::int)::text as d`, [n]))[0]!.d as string

type InvOpts = { vis?: string; mode?: string | null; ticker?: string | null; institution?: string | null; holder?: string | null; rate?: number | null; index?: string | null; maturity?: string | null; notes?: string | null }
const inv = (uid: string, name: string, category: string, o: InvOpts = {}) =>
  ctx
    .as(uid, `select public.create_investment($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as id`, [
      name, category, o.vis ?? 'private', o.mode ?? null, o.ticker ?? null, o.institution ?? null, o.holder ?? null, o.rate ?? null, o.index ?? null, o.maturity ?? null, o.notes ?? null,
    ])
    .then((r) => r[0]!.id as string)
const stock = (uid: string, name: string, ticker: string, o: InvOpts = {}) => inv(uid, name, 'stock', { ticker, ...o })

type MvOpts = { qty?: string | number | null; fees?: number; tax?: number; wallet?: string | null; note?: string | null; key?: string | null }
const mv = (uid: string, invId: string, kind: string, date: string, cents: number, o: MvOpts = {}) =>
  ctx
    .as(uid, `select public.record_investment_movement($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as id`, [
      invId, kind, date, cents, o.qty == null ? null : String(o.qty), o.fees ?? 0, o.tax ?? 0, o.wallet ?? null, o.note ?? null, o.key ?? null,
    ])
    .then((r) => r[0]!.id as string)

const pos = async (uid: string, invId: string) => {
  const r = (await ctx.as(uid, `select * from public.investment_positions where investment_id = $1`, [invId]))[0]
  if (!r) return null
  return {
    qty: Number(r.quantity), basis: Number(r.cost_basis_cents), in: Number(r.capital_in_cents), out: Number(r.capital_out_cents),
    amort: Number(r.amortization_cents), realized: Number(r.realized_result_cents), income: Number(r.income_received_cents),
    avg: r.avg_price_cents == null ? null : Number(r.avg_price_cents), market: r.market_value_cents == null ? null : Number(r.market_value_cents), count: Number(r.movements_count),
  }
}
const balance = async (uid: string, wallet: string) => Number((await ctx.as(uid, `select balance_cents from public.wallet_balances where wallet_id = $1`, [wallet]))[0]!.balance_cents)
const txCount = async () => Number((await ctx.admin(`select count(*)::int as n from public.transactions`))[0]!.n)
const valuation = (uid: string, invId: string, asOf: string, unit: number | null, total: number | null) =>
  ctx.as(uid, `select public.record_investment_valuation($1,$2,$3,$4) as id`, [invId, asOf, unit == null ? null : String(unit), total]).then((r) => r[0]!.id as string)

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
  anaVoucher = (await as(ids.ana, `select public.create_wallet($1,'Vale','meal_voucher','private') as id`, [familyId]))[0]!.id
  await mkIncome(anaMain, 10_000_000)
}, 60000)
afterAll(async () => ctx.db.close())
const mkIncome = (wallet: string, cents: number) =>
  ctx.as(ids.ana, `select public.create_transaction($1,'income',$2,'Saldo','2025-01-02')`, [wallet, cents])

// ---------------------------------------------------------------------------------------------
describe('cadastro, edição e exclusão', () => {
  it('cria ação privada: ticker em maiúsculas, modo por unidade, dono = criador', async () => {
    const id = await stock(ids.ana, 'Petrobras PN', ' petr4 ', { institution: 'Corretora X', notes: 'longo prazo' })
    const [row] = await ctx.as(ids.ana, `select ticker, category, visibility, owner_id, valuation_mode, institution, created_by from public.investments where id = $1`, [id])
    expect(row).toEqual({ ticker: 'PETR4', category: 'stock', visibility: 'private', owner_id: ids.ana, valuation_mode: 'unit_price', institution: 'Corretora X', created_by: ids.ana })
  })

  it('renda fixa nasce por valor total e aceita taxa, indexador e vencimento', async () => {
    const id = await inv(ids.ana, 'CDB Banco Y 110% CDI', 'cdb_rdb', { rate: 110, index: 'cdi', maturity: '2030-01-10' })
    const [row] = await ctx.as(ids.ana, `select valuation_mode, contracted_rate_pct, index_kind, maturity_on::text as maturity_on, ticker from public.investments where id = $1`, [id])
    expect({ ...row, contracted_rate_pct: Number(row!.contracted_rate_pct) }).toEqual({ valuation_mode: 'total_value', contracted_rate_pct: 110, index_kind: 'cdi', maturity_on: '2030-01-10', ticker: null })
  })

  it('não aceita campos que não fazem sentido para a categoria', async () => {
    await expect(stock(ids.ana, 'Ação com taxa', 'ABCD3', { rate: 10 })).rejects.toThrow('invalid_investment')
    await expect(stock(ids.ana, 'Ação com vencimento', 'ABCD3', { maturity: '2030-01-01' })).rejects.toThrow('invalid_investment')
    await expect(inv(ids.ana, 'Ação sem código', 'stock')).rejects.toThrow('invalid_investment')
    await expect(inv(ids.ana, 'CDB por cotas', 'cdb_rdb', { mode: 'unit_price' })).rejects.toThrow('invalid_investment')
    await expect(inv(ids.ana, 'Cripto sem símbolo', 'crypto')).rejects.toThrow('invalid_investment')
  })

  it('valida nome e ticker; recusa nome repetido do mesmo dono, mas não de outro', async () => {
    await expect(stock(ids.ana, '   ', 'XXXX3')).rejects.toThrow('invalid_name')
    await expect(stock(ids.ana, 'Ticker ruim', 'pe tr4!')).rejects.toThrow('invalid_ticker')
    await stock(ids.ana, 'Vale ON', 'VALE3')
    await expect(stock(ids.ana, ' vale on ', 'VALE3')).rejects.toThrow('investment_name_taken')
    await expect(stock(ids.beto, 'Vale ON', 'VALE3')).resolves.toBeTruthy()
  })

  it('edita dados do cadastro mas não a categoria; quem só vê ou não enxerga é recusado', async () => {
    const id = await stock(ids.ana, 'Itaú PN', 'ITUB4')
    await ctx.as(ids.ana, `select public.update_investment($1, 'Itaú Unibanco', 'itub4', 'Corretora Z', null, null, null, null, 'nota')`, [id])
    const [row] = await ctx.as(ids.ana, `select name, institution, notes, category from public.investments where id = $1`, [id])
    expect(row).toEqual({ name: 'Itaú Unibanco', institution: 'Corretora Z', notes: 'nota', category: 'stock' })
    await expect(ctx.as(ids.ana, `select public.update_investment($1, 'x', null, null, null, 10, null, null, null)`, [id])).rejects.toThrow('invalid_investment')
    await expect(ctx.as(ids.beto, `select public.update_investment($1, 'Invadido')`, [id])).rejects.toThrow('investment_not_found')
    await expect(ctx.as(ids.caio, `select public.archive_investment($1)`, [id])).rejects.toThrow('investment_not_found')
  })

  it('arquivar tira da lista de ativos, libera o nome e bloqueia novos movimentos', async () => {
    const id = await stock(ids.ana, 'Para arquivar', 'ARQV3')
    await mv(ids.ana, id, 'buy', D.d1, 10000, { qty: 10 })
    await ctx.as(ids.ana, `select public.archive_investment($1)`, [id])
    await expect(mv(ids.ana, id, 'buy', D.d5, 1000, { qty: 1 })).rejects.toThrow('investment_archived')
    await expect(stock(ids.ana, 'Para arquivar', 'ARQV3')).resolves.toBeTruthy() // nome liberado
    expect((await pos(ids.ana, id))!.qty).toBe(10) // histórico preservado
  })

  it('exige login e bloqueia o anônimo', async () => {
    await expect(ctx.as('', `select public.create_investment('x','other','private')`)).rejects.toThrow('not_authenticated')
    await expect(ctx.asAnon(`select public.create_investment('x','other','private')`)).rejects.toThrow(/permission denied/)
  })
})

// ---------------------------------------------------------------------------------------------
describe('quantidade, preço médio e resultado', () => {
  it('preço médio ponderado e venda parcial (custo baixado proporcional)', async () => {
    const id = await stock(ids.ana, 'WEGE', 'WEGE3')
    await mv(ids.ana, id, 'buy', D.d1, 20000, { qty: 10, fees: 100 }) // R$ 20,00 por ação
    await mv(ids.ana, id, 'buy', D.d5, 30000, { qty: 10 }) // R$ 30,00 por ação
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 20, basis: 50000, avg: 2500, in: 50000, out: 0, realized: 0 })

    await mv(ids.ana, id, 'sell', D.d10, 15000, { qty: 5 }) // vende 5 a R$ 30,00
    // custo baixado = 50000 × 5/20 = 12500 → resultado realizado = 15000 − 12500
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 15, basis: 37500, avg: 2500, out: 15000, realized: 2500 })
  })

  it('quantidade fracionada (cripto) sem erro de ponto flutuante', async () => {
    const id = await inv(ids.ana, 'Bitcoin', 'crypto', { ticker: 'BTC' })
    await mv(ids.ana, id, 'buy', D.d1, 100000, { qty: '0.12345678' })
    await mv(ids.ana, id, 'buy', D.d5, 50000, { qty: '0.00000002' })
    const [r] = await ctx.as(ids.ana, `select quantity::text as q from public.investment_positions where investment_id = $1`, [id])
    expect(r!.q).toBe('0.12345680')
    await mv(ids.ana, id, 'sell', D.d10, 60000, { qty: '0.06172840' }) // metade exata
    const [after] = await ctx.as(ids.ana, `select quantity::text as q, cost_basis_cents from public.investment_positions where investment_id = $1`, [id])
    expect(after!.q).toBe('0.06172840')
    expect(Number(after!.cost_basis_cents)).toBe(75000) // 150000 × metade
  })

  it('compra retroativa recalcula o preço médio das vendas posteriores', async () => {
    const id = await stock(ids.ana, 'Retroativo', 'RETR3')
    await mv(ids.ana, id, 'buy', D.d10, 10000, { qty: 10 })
    await mv(ids.ana, id, 'sell', D.d20, 12000, { qty: 10 })
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 0, basis: 0, realized: 2000 })
    await mv(ids.ana, id, 'buy', D.d5, 20000, { qty: 10 }) // aparece ANTES na linha do tempo
    // 05: compra 10 (20000) · 10: compra 10 (10000) · 20: vende 10 → baixa 30000 × 10/20 = 15000
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 10, basis: 15000, realized: -3000 })
  })

  it('recusa vender mais do que tem (em qualquer data) e apagar compra de que uma venda depende', async () => {
    const id = await stock(ids.ana, 'Limites', 'LIMI3')
    const buy = await mv(ids.ana, id, 'buy', D.d5, 10000, { qty: 10 })
    await expect(mv(ids.ana, id, 'sell', D.d10, 20000, { qty: 11 })).rejects.toThrow('insufficient_quantity')
    await expect(mv(ids.ana, id, 'sell', D.d1, 1000, { qty: 1 })).rejects.toThrow('insufficient_quantity') // antes de comprar
    await mv(ids.ana, id, 'sell', D.d10, 10000, { qty: 10 }) // tudo, exatamente
    await expect(ctx.as(ids.ana, `select public.delete_investment_movement($1)`, [buy])).rejects.toThrow('insufficient_quantity')
    expect((await pos(ids.ana, id))!.count).toBe(2) // nada foi desfeito pela metade
  })

  it('editar movimento recalcula e recusa edição que deixaria a posição impossível', async () => {
    const id = await stock(ids.ana, 'Edição', 'EDIT3')
    const buy = await mv(ids.ana, id, 'buy', D.d1, 10000, { qty: 10 })
    await mv(ids.ana, id, 'sell', D.d10, 6000, { qty: 5 })
    await ctx.as(ids.ana, `select public.update_investment_movement($1, $2, 20000, 10, 0, 0, 'corrigido')`, [buy, D.d1])
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 5, basis: 10000, realized: -4000 }) // 20000 × 5/10 = 10000
    await expect(ctx.as(ids.ana, `select public.update_investment_movement($1, $2, 20000, 4, 0, 0, null)`, [buy, D.d1])).rejects.toThrow('insufficient_quantity')
    expect((await pos(ids.ana, id))!.qty).toBe(5)
  })

  it('renda fixa: resgate devolve capital primeiro; só o excedente é resultado', async () => {
    const id = await inv(ids.ana, 'CDB 2', 'cdb_rdb')
    await mv(ids.ana, id, 'contribution', D.d1, 100000)
    await mv(ids.ana, id, 'redemption', D.d10, 30000)
    expect(await pos(ids.ana, id)).toMatchObject({ basis: 70000, realized: 0, in: 100000, out: 30000 })
    await mv(ids.ana, id, 'redemption', D.d20, 80000)
    expect(await pos(ids.ana, id)).toMatchObject({ basis: 0, realized: 10000, out: 110000 })
  })

  it('quantidade é exigida onde há preço unitário e proibida onde o controle é por valor', async () => {
    const s = await stock(ids.ana, 'Qtd', 'QTDE3')
    const c = await inv(ids.ana, 'CDB qtd', 'cdb_rdb')
    await expect(mv(ids.ana, s, 'buy', D.d1, 1000)).rejects.toThrow('quantity_required')
    await expect(mv(ids.ana, c, 'contribution', D.d1, 1000, { qty: 1 })).rejects.toThrow('quantity_not_allowed')
    await expect(mv(ids.ana, s, 'dividend', D.d1, 1000, { qty: 1 })).rejects.toThrow('quantity_not_allowed')
    await expect(mv(ids.ana, s, 'buy', D.d1, 1000, { qty: 0 })).rejects.toThrow()
  })

  it('amortização devolve capital: reduz o custo, não é rendimento, e o excedente vira resultado', async () => {
    const id = await inv(ids.ana, 'FII Amort', 'fii', { ticker: 'AMRT11' })
    await mv(ids.ana, id, 'buy', D.d1, 100000, { qty: 100 })
    await mv(ids.ana, id, 'amortization', D.d10, 30000)
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 100, basis: 70000, amort: 30000, out: 30000, income: 0, realized: 0 })
    await mv(ids.ana, id, 'amortization', D.d20, 80000)
    expect(await pos(ids.ana, id)).toMatchObject({ basis: 0, amort: 110000, income: 0, realized: 10000 })
  })

  it('proventos somam em "recebidos" (líquido) sem mexer em custo, capital nem resultado', async () => {
    const id = await inv(ids.ana, 'FII Prov', 'fii', { ticker: 'PROV11' })
    await mv(ids.ana, id, 'buy', D.d1, 100000, { qty: 100 })
    await mv(ids.ana, id, 'dividend', D.d5, 500)
    await mv(ids.ana, id, 'jcp', D.d10, 850, { tax: 150 })
    await mv(ids.ana, id, 'fii_yield', D.d15, 1000)
    await mv(ids.ana, id, 'fixed_income_interest', D.d20, 200)
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 100, basis: 100000, in: 100000, out: 0, realized: 0, income: 2550 })
    await expect(mv(ids.ana, id, 'buy', D.d25, 1000, { qty: 1, tax: 10 })).rejects.toThrow('invalid_tax')
  })

  it('valida valor, data e idempotência', async () => {
    const id = await stock(ids.ana, 'Valida', 'VALI3')
    await expect(mv(ids.ana, id, 'buy', D.d1, 0, { qty: 1 })).rejects.toThrow('invalid_amount')
    await expect(mv(ids.ana, id, 'buy', D.d1, 1_000_000_000_000, { qty: 1 })).rejects.toThrow('invalid_amount')
    await expect(mv(ids.ana, id, 'buy', '1999-01-01', 100, { qty: 1 })).rejects.toThrow('invalid_date')
    const key = '00000000-0000-4000-8000-0000000000f1'
    const a = await mv(ids.ana, id, 'buy', D.d1, 1000, { qty: 1, key })
    const b = await mv(ids.ana, id, 'buy', D.d1, 1000, { qty: 1, key })
    expect(b).toBe(a)
    expect((await pos(ids.ana, id))!.count).toBe(1)
  })
})

// ---------------------------------------------------------------------------------------------
describe('integração com as carteiras', () => {
  it('aporte com carteira: o dinheiro sai (investment_out) e NÃO vira despesa', async () => {
    const id = await inv(ids.ana, 'Tesouro Selic', 'treasury', { rate: 0, index: 'selic' })
    const before = await balance(ids.ana, anaMain)
    const mid = await mv(ids.ana, id, 'contribution', D.d10, 50000, { wallet: anaMain })
    expect(await balance(ids.ana, anaMain)).toBe(before - 50000)
    const [t] = await ctx.as(ids.ana, `select t.kind, t.amount_cents, t.description from public.investment_movements m join public.transactions t on t.id = m.wallet_transaction_id where m.id = $1`, [mid])
    expect(t).toMatchObject({ kind: 'investment_out', description: 'Aporte em Tesouro Selic' })
    const exp = await ctx.admin(`select count(*)::int as n from public.transactions where kind = 'expense' and description like 'Aporte%'`)
    expect(exp[0]!.n).toBe(0)
  })

  it('resgate com carteira: o dinheiro volta (investment_in) e NÃO vira receita', async () => {
    const id = await inv(ids.ana, 'CDB resgate', 'cdb_rdb')
    await mv(ids.ana, id, 'contribution', D.d1, 100000)
    const before = await balance(ids.ana, anaMain)
    await mv(ids.ana, id, 'redemption', D.d10, 40000, { wallet: anaMain })
    expect(await balance(ids.ana, anaMain)).toBe(before + 40000) // entrada: o sinal da view está certo
    const inc = await ctx.admin(`select count(*)::int as n from public.transactions where kind = 'income' and description like 'Resgate%'`)
    expect(inc[0]!.n).toBe(0)
    const kinds = await ctx.admin(`select kind from public.transactions where description like 'Resgate de CDB resgate'`)
    expect(kinds).toEqual([{ kind: 'investment_in' }])
  })

  it('provento com carteira entra como receita, na categoria "Rendimentos de investimentos"', async () => {
    const id = await inv(ids.ana, 'FII Renda', 'fii', { ticker: 'RNDA11' })
    await mv(ids.ana, id, 'buy', D.d1, 100000, { qty: 10 })
    const before = await balance(ids.ana, anaMain)
    await mv(ids.ana, id, 'fii_yield', D.d10, 1234, { wallet: anaMain })
    expect(await balance(ids.ana, anaMain)).toBe(before + 1234)
    const [t] = await ctx.admin(`select t.kind, c.name as category from public.transactions t left join public.categories c on c.id = t.category_id where t.description = 'Rendimento de FII Renda'`)
    expect(t).toEqual({ kind: 'income', category: 'Rendimentos de investimentos' })
  })

  it('sem carteira de liquidação nenhum saldo do app é tocado', async () => {
    const id = await stock(ids.ana, 'Sem carteira', 'SEMC3')
    const n = await txCount()
    const before = await balance(ids.ana, anaMain)
    await mv(ids.ana, id, 'buy', D.d1, 10000, { qty: 10 })
    expect(await txCount()).toBe(n)
    expect(await balance(ids.ana, anaMain)).toBe(before)
  })

  it('vale-alimentação, carteira alheia e carteira de outro núcleo são recusados', async () => {
    const id = await stock(ids.ana, 'Recusas', 'RECU3')
    await expect(mv(ids.ana, id, 'buy', D.d1, 1000, { qty: 1, wallet: anaVoucher })).rejects.toThrow('voucher_not_allowed_for_investments')
    await expect(mv(ids.ana, id, 'buy', D.d1, 1000, { qty: 1, wallet: betoMain })).rejects.toThrow('no_wallet_access')
    await expect(mv(ids.ana, id, 'buy', D.d1, 1000, { qty: 1, wallet: '00000000-0000-4000-8000-0000000000aa' })).rejects.toThrow('no_wallet_access')
    expect(await balance(ids.ana, anaVoucher)).toBe(0)
  })

  it('tudo ou nada: movimento recusado não deixa lançamento bancário para trás', async () => {
    const id = await stock(ids.ana, 'Atômico', 'ATOM3')
    const n = await txCount()
    await expect(mv(ids.ana, id, 'sell', D.d10, 5000, { qty: 5, wallet: anaMain })).rejects.toThrow('insufficient_quantity')
    expect(await txCount()).toBe(n)
  })

  it('o lançamento bancário do movimento só muda pelo movimento (editar e excluir sincronizam os dois lados)', async () => {
    const id = await inv(ids.ana, 'Sincronia', 'cdb_rdb')
    const mid = await mv(ids.ana, id, 'contribution', D.d10, 20000, { wallet: anaMain })
    const [{ wallet_transaction_id: txId }] = (await ctx.admin(`select wallet_transaction_id from public.investment_movements where id = $1`, [mid])) as any
    await expect(ctx.as(ids.ana, `select public.update_transaction($1, 1, 'x', '2025-06-10')`, [txId])).rejects.toThrow('linked_to_investment')
    await expect(ctx.as(ids.ana, `select public.delete_transaction($1)`, [txId])).rejects.toThrow('linked_to_investment')

    const before = await balance(ids.ana, anaMain)
    await ctx.as(ids.ana, `select public.update_investment_movement($1, $2, 25000, null, 0, 0, null)`, [mid, D.d10])
    expect(await balance(ids.ana, anaMain)).toBe(before - 5000)
    await ctx.as(ids.ana, `select public.delete_investment_movement($1)`, [mid])
    expect(await balance(ids.ana, anaMain)).toBe(before + 20000)
    expect(await ctx.as(ids.ana, `select 1 from public.transactions where id = $1`, [txId])).toEqual([])
    const events = (await ctx.as(ids.ana, `select action from public.investment_movement_events where movement_id = $1 order by id`, [mid])).map((r) => r.action)
    expect(events).toEqual(['create', 'update', 'delete'])
  })

  it('movimento com data futura fica como valor agendado e não entra no saldo de hoje', async () => {
    const id = await inv(ids.ana, 'Agendado', 'cdb_rdb')
    const before = await balance(ids.ana, anaMain)
    await mv(ids.ana, id, 'contribution', await today(7), 30000, { wallet: anaMain })
    expect(await balance(ids.ana, anaMain)).toBe(before)
    expect(await pos(ids.ana, id)).toMatchObject({ basis: 0, in: 0 }) // posição também é "até hoje"
  })
})

// ---------------------------------------------------------------------------------------------
describe('valor de mercado e resultado não realizado', () => {
  it('por preço unitário: quantidade atual × último preço', async () => {
    const id = await stock(ids.ana, 'Avaliada', 'AVAL3')
    await mv(ids.ana, id, 'buy', D.d1, 50000, { qty: 20 })
    expect((await pos(ids.ana, id))!.market).toBeNull() // sem preço: não inventa
    await valuation(ids.ana, id, D.d5, 2000, null)
    await valuation(ids.ana, id, D.d10, 3000, null)
    expect(await pos(ids.ana, id)).toMatchObject({ qty: 20, market: 60000, basis: 50000 }) // não realizado = 10000
    await valuation(ids.ana, id, D.d10, 3100, null) // mesmo dia: atualiza
    expect((await pos(ids.ana, id))!.market).toBe(62000)
  })

  it('por valor total: último valor informado + movimentos posteriores', async () => {
    const id = await inv(ids.ana, 'CDB valor', 'cdb_rdb')
    await mv(ids.ana, id, 'contribution', D.d1, 100000)
    await valuation(ids.ana, id, D.d10, null, 105000)
    expect((await pos(ids.ana, id))!.market).toBe(105000)
    await mv(ids.ana, id, 'contribution', D.d20, 20000)
    expect((await pos(ids.ana, id))!.market).toBe(125000)
    await mv(ids.ana, id, 'redemption', D.d25, 10000)
    expect((await pos(ids.ana, id))!.market).toBe(115000)
  })

  it('recusa avaliação no modo errado, no futuro ou sem valor; permite excluir', async () => {
    const s = await stock(ids.ana, 'Aval erro', 'AERR3')
    const c = await inv(ids.ana, 'CDB aval erro', 'cdb_rdb')
    await expect(valuation(ids.ana, s, D.d1, null, 1000)).rejects.toThrow('invalid_valuation')
    await expect(valuation(ids.ana, c, D.d1, 10, null)).rejects.toThrow('invalid_valuation')
    await expect(valuation(ids.ana, s, D.d1, 0, null)).rejects.toThrow('invalid_valuation')
    await expect(valuation(ids.ana, s, await today(3), 10, null)).rejects.toThrow('invalid_date')
    const vid = await valuation(ids.ana, s, D.d1, 10, null)
    await ctx.as(ids.ana, `select public.delete_investment_valuation($1)`, [vid])
    expect(await ctx.as(ids.ana, `select 1 from public.investment_valuations where id = $1`, [vid])).toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------
describe('permissões individuais e compartilhadas, RLS', () => {
  let priv: string
  let shared: string

  beforeAll(async () => {
    priv = await stock(ids.beto, 'Privado do Beto', 'PRIV3')
    await mv(ids.beto, priv, 'buy', D.d1, 10000, { qty: 10 })
    await valuation(ids.beto, priv, D.d5, 1500, null)
    await ctx.as(ids.ana, `update public.family_members set can_create_shared_wallets = true where user_id = $1`, [ids.beto]).catch(() => {})
    await ctx.admin(`update public.family_members set can_create_shared_wallets = true where user_id = $1`, [ids.beto])
    shared = await inv(ids.beto, 'Carteira do Casal', 'fund', { vis: 'shared', holder: ids.beto })
  })

  it('o administrador NÃO enxerga investimento privado do integrante (nenhuma tabela, view ou auditoria)', async () => {
    for (const q of [
      `select 1 from public.investments where id = $1`,
      `select 1 from public.investment_movements where investment_id = $1`,
      `select 1 from public.investment_movement_events where investment_id = $1`,
      `select 1 from public.investment_valuations where investment_id = $1`,
      `select 1 from public.investment_positions where investment_id = $1`,
    ]) expect(await ctx.as(ids.ana, q, [priv])).toEqual([])
    expect((await ctx.as(ids.beto, `select 1 from public.investment_positions where investment_id = $1`, [priv])).length).toBe(1)
    await expect(mv(ids.ana, priv, 'buy', D.d5, 100, { qty: 1 })).rejects.toThrow('investment_not_found')
    await expect(valuation(ids.ana, priv, D.d5, 10, null)).rejects.toThrow('investment_not_found')
    await expect(ctx.as(ids.ana, `select public.archive_investment($1)`, [priv])).rejects.toThrow('investment_not_found')
  })

  it('outro núcleo e anônimo não enxergam nada', async () => {
    expect(await ctx.as(ids.caio, `select 1 from public.investments where id in ($1, $2)`, [priv, shared])).toEqual([])
    expect(await ctx.as(ids.dani, `select 1 from public.investment_positions`)).toEqual([])
    for (const t of ['investments', 'investment_members', 'investment_movements', 'investment_movement_events', 'investment_valuations', 'investment_positions']) {
      await expect(ctx.asAnon(`select * from public.${t}`)).rejects.toThrow(/permission denied/)
    }
  })

  it('compartilhado: criador gerencia; o administrador só entra se for adicionado', async () => {
    expect((await ctx.as(ids.beto, `select private.investment_access_level($1) as l`, [shared]))[0]!.l).toBe(3)
    expect(await ctx.as(ids.ana, `select 1 from public.investments where id = $1`, [shared])).toEqual([])
    const [h] = await ctx.as(ids.beto, `select holder_id from public.investments where id = $1`, [shared])
    expect(h!.holder_id).toBe(ids.beto)
  })

  it('níveis view / edit / manage valem para movimentos, avaliações e cadastro', async () => {
    await ctx.as(ids.beto, `select public.set_investment_member($1, $2, 'view')`, [shared, ids.ana])
    expect(await ctx.as(ids.ana, `select 1 from public.investments where id = $1`, [shared])).toHaveLength(1)
    await expect(mv(ids.ana, shared, 'contribution', D.d1, 1000)).rejects.toThrow('no_investment_access')
    await expect(valuation(ids.ana, shared, D.d1, null, 1000)).rejects.toThrow('no_investment_access')

    await ctx.as(ids.beto, `select public.set_investment_member($1, $2, 'edit')`, [shared, ids.ana])
    await expect(mv(ids.ana, shared, 'contribution', D.d1, 1000)).resolves.toBeTruthy()
    await expect(valuation(ids.ana, shared, D.d1, null, 1500)).resolves.toBeTruthy()
    await expect(ctx.as(ids.ana, `select public.update_investment($1, 'Renomeado')`, [shared])).rejects.toThrow('no_investment_access')
    await expect(ctx.as(ids.ana, `select public.set_investment_member($1, $2, 'manage')`, [shared, ids.ana])).rejects.toThrow('no_investment_access')

    await ctx.as(ids.beto, `select public.set_investment_member($1, $2, 'manage')`, [shared, ids.ana])
    await expect(ctx.as(ids.ana, `select public.update_investment($1, 'Renomeado pela Ana')`, [shared])).resolves.toBeTruthy()
  })

  it('participantes: só integrantes do núcleo, só em compartilhado, nunca sem gerente', async () => {
    await expect(ctx.as(ids.beto, `select public.set_investment_member($1, $2, 'view')`, [shared, ids.caio])).rejects.toThrow('not_family_member')
    await expect(ctx.as(ids.beto, `select public.set_investment_member($1, $2, 'view')`, [priv, ids.ana])).rejects.toThrow('investment_not_shared')
    // Beto e Ana são gerentes: um pode sair, o último não
    await ctx.as(ids.ana, `select public.remove_investment_member($1, $2)`, [shared, ids.beto])
    await expect(ctx.as(ids.ana, `select public.remove_investment_member($1, $2)`, [shared, ids.ana])).rejects.toThrow('cannot_remove_last_manager')
    await expect(ctx.as(ids.ana, `select public.set_investment_member($1, $2, 'view')`, [shared, ids.ana])).rejects.toThrow('cannot_remove_last_manager')
    expect(await ctx.as(ids.beto, `select 1 from public.investments where id = $1`, [shared])).toEqual([]) // quem saiu perde o acesso
    await ctx.as(ids.ana, `select public.set_investment_member($1, $2, 'edit')`, [shared, ids.beto])
  })

  it('integrante sem a permissão individual não cria investimento compartilhado', async () => {
    await ctx.admin(`update public.family_members set can_create_shared_wallets = false where user_id = $1`, [ids.beto])
    await expect(inv(ids.beto, 'Sem permissão', 'fund', { vis: 'shared' })).rejects.toThrow('cannot_create_shared_investment')
    await expect(inv(ids.ana, 'Titular inválido', 'fund', { vis: 'shared', holder: ids.caio })).rejects.toThrow('invalid_holder')
  })

  it('cliente não escreve direto nas tabelas, nem forja auditoria; funções internas ficam fechadas', async () => {
    await expect(ctx.as(ids.beto, `insert into public.investments (family_id, name, category, visibility, owner_id, valuation_mode, created_by) values ($1,'x','other','private',$2,'total_value',$2)`, [familyId, ids.beto])).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.beto, `update public.investment_movements set amount_cents = 1`)).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.beto, `delete from public.investment_movement_events`)).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.beto, `select private.validate_movement('unit_price','buy',1,0,0)`)).rejects.toThrow(/permission denied/)
    await expect(ctx.as(ids.beto, `select private.guard_linked_transactions()`)).rejects.toThrow(/permission denied/)
    // o replay chamado direto continua limitado pela RLS de quem chama
    const [r] = await ctx.as(ids.ana, `select quantity from private.replay_position($1)`, [priv])
    expect(Number(r!.quantity)).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------
describe('patrimônio individual e consolidado', () => {
  it('soma só o que a pessoa enxerga: privado próprio + compartilhado do qual participa', async () => {
    const a1 = await stock(ids.ana, 'Pat A1', 'PATA3')
    await mv(ids.ana, a1, 'buy', D.d1, 10000, { qty: 10 })
    await valuation(ids.ana, a1, D.d5, 1200, null) // 12000
    const b1 = await stock(ids.beto, 'Pat B1', 'PATB3')
    await mv(ids.beto, b1, 'buy', D.d1, 20000, { qty: 10 })
    await valuation(ids.beto, b1, D.d5, 2500, null) // 25000

    const total = async (uid: string, where: string) =>
      (await ctx.as(uid, `select coalesce(sum(market_value_cents),0)::bigint as v, coalesce(sum(cost_basis_cents),0)::bigint as c from public.investment_positions p join public.investments i on i.id = p.investment_id where ${where}`))[0]!
    const anaPrivate = await total(ids.ana, `i.owner_id = '${ids.ana}'`)
    const betoPrivate = await total(ids.beto, `i.owner_id = '${ids.beto}'`)
    const anaAll = await total(ids.ana, `true`)
    const betoAll = await total(ids.beto, `true`)

    // o consolidado da Ana inclui só o que ela vê: nada do privado do Beto
    expect(Number(anaAll.v)).toBeGreaterThanOrEqual(Number(anaPrivate.v))
    const betoPrivateIds = (await ctx.admin(`select id from public.investments where owner_id = $1`, [ids.beto])).map((r) => r.id)
    const anaSeen = (await ctx.as(ids.ana, `select investment_id from public.investment_positions`)).map((r) => r.investment_id)
    for (const bid of betoPrivateIds) expect(anaSeen).not.toContain(bid)
    // e o do Beto não inclui os privados da Ana
    const anaPrivateIds = (await ctx.admin(`select id from public.investments where owner_id = $1`, [ids.ana])).map((r) => r.id)
    const betoSeen = (await ctx.as(ids.beto, `select investment_id from public.investment_positions`)).map((r) => r.investment_id)
    for (const aid of anaPrivateIds) expect(betoSeen).not.toContain(aid)
    expect(Number(betoAll.v)).toBeGreaterThanOrEqual(Number(betoPrivate.v))
    expect(Number(betoPrivate.c)).toBeGreaterThan(0)
  })
})
