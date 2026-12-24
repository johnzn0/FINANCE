import { z } from 'zod'
import { parseDecimal, reaisToCentsPlain, toPlainString } from './decimal'

/** Validação de formulários. O banco valida de novo: isto existe para dar resposta rápida e clara. */
const email = z.string().trim().toLowerCase().pipe(z.email('Informe um e-mail válido.'))

/** Regra única de senha nova: vale para o cadastro e para a redefinição. 72 é o limite do bcrypt no Supabase. */
export const PASSWORD_MIN = 8
export const newPassword = z
  .string()
  .min(PASSWORD_MIN, `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`)
  .max(72, 'Use no máximo 72 caracteres.')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Informe sua senha.'),
})

export const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Informe seu nome.').max(80, 'Use no máximo 80 caracteres.'),
  email,
  password: newPassword,
})

export const forgotPasswordSchema = z.object({ email })

export const resetPasswordSchema = z
  .object({
    password: newPassword,
    password_confirm: z.string().min(1, 'Repita a nova senha.'),
  })
  .refine((v) => v.password === v.password_confirm, {
    message: 'As senhas não são iguais.',
    path: ['password_confirm'],
  })

export const profileNameSchema = z.object({
  name: z.string().trim().min(1, 'Informe seu nome.').max(80, 'Use no máximo 80 caracteres.'),
})

export const familyNameSchema = z.object({
  name: z.string().trim().min(1, 'Dê um nome ao núcleo.').max(80, 'Use no máximo 80 caracteres.'),
})

export const inviteCodeSchema = z.object({
  code: z
    .string()
    .transform((v) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase())
    .pipe(z.string().length(12, 'O código tem 12 letras e números.')),
})

export const walletSchema = z.object({
  name: z.string().trim().min(1, 'Dê um nome à carteira.').max(60, 'Use no máximo 60 caracteres.'),
  kind: z.enum(['bank_account', 'meal_voucher', 'cash', 'other'], { error: 'Escolha o tipo da carteira.' }),
})

/** Categoria própria. Ícone e cor vêm de listas fechadas (features/categories/catalog.ts); o banco confere de novo. */
export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Dê um nome à categoria.').max(40, 'Use no máximo 40 caracteres.'),
  kind: z.enum(['expense', 'income'], { error: 'Escolha o tipo.' }),
  icon: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Escolha um ícone.').max(40),
  color: z.enum(['blue', 'cyan', 'indigo', 'violet', 'pink', 'amber', 'brown', 'slate'], { error: 'Escolha uma cor.' }),
})

export type FieldErrors = Record<string, string>
export type ParseResult<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors }

/** Lê um <form> e valida; devolve a primeira mensagem de cada campo. */
export function parseForm<S extends z.ZodType>(schema: S, form: HTMLFormElement): ParseResult<z.output<S>> {
  const raw = Object.fromEntries(new FormData(form).entries())
  const result = schema.safeParse(raw)
  if (result.success) return { ok: true, data: result.data }
  const errors: FieldErrors = {}
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? 'form')
    if (!(key in errors)) errors[key] = issue.message
  }
  return { ok: false, errors }
}

export function formatInviteCode(code: string): string {
  return code.replace(/(.{4})(?=.)/g, '$1-')
}

// Lançamentos ---------------------------------------------------------------------------------
const amountCents = z
  .string()
  .regex(/^\d{1,12}$/, 'Informe um valor.')
  .transform(Number)
  .pipe(z.number().int().min(1, 'Informe um valor maior que zero.'))

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data.')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) && d.getUTCFullYear() >= 2000
  }, 'Data inválida.')

const optionalUuid = z
  .string()
  .transform((v) => (v === '' ? null : v))
  .pipe(z.uuid().nullable())

const optionalNote = z
  .string()
  .trim()
  .max(1000, 'Use no máximo 1.000 caracteres.')
  .transform((v) => (v === '' ? null : v))

export const transactionSchema = z.object({
  kind: z.enum(['income', 'expense'], { error: 'Escolha receita ou despesa.' }),
  amount_cents: amountCents,
  description: z.string().trim().min(1, 'Descreva o lançamento.').max(200, 'Use no máximo 200 caracteres.'),
  wallet_id: z.uuid('Escolha a carteira.'),
  category_id: optionalUuid,
  occurred_on: isoDate,
  note: optionalNote,
})

export const editTransactionSchema = transactionSchema.omit({ kind: true, wallet_id: true })

export const transferSchema = z
  .object({
    from_wallet_id: z.uuid('Escolha a carteira de origem.'),
    to_wallet_id: z.uuid('Escolha a carteira de destino.'),
    amount_cents: amountCents,
    occurred_on: isoDate,
    note: optionalNote,
  })
  .refine((v) => v.from_wallet_id !== v.to_wallet_id, {
    message: 'Origem e destino precisam ser diferentes.',
    path: ['to_wallet_id'],
  })

// Investimentos ---------------------------------------------------------------------------------
const categories = ['stock', 'fii', 'etf', 'cdb_rdb', 'lci_lca', 'treasury', 'fund', 'crypto', 'other'] as const
const movementKinds = ['contribution', 'buy', 'redemption', 'sell', 'dividend', 'jcp', 'fii_yield', 'fixed_income_interest', 'amortization'] as const
const positionKinds: readonly string[] = ['buy', 'sell', 'contribution', 'redemption']
const tickerRequiredFor: readonly string[] = ['stock', 'fii', 'etf', 'crypto']

const emptyToNull = (v: string) => (v.trim() === '' ? null : v)

/** Campo que pode não estar no formulário (ex.: ticker em CDB): ausente = vazio. */
const orEmpty = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === undefined || v === null ? '' : v), schema)

const optionalText = (max: number) =>
  orEmpty(z.string().trim().max(max, `Use no máximo ${max} caracteres.`).transform((v) => (v === '' ? null : v)))

const optionalDate = orEmpty(z.string().transform(emptyToNull).pipe(isoDate.nullable()))

const optionalRate = orEmpty(z.string()).pipe(z.string().transform((v, ctx) => {
  const t = v.trim().replace(',', '.')
  if (!t) return null
  if (!/^\d{1,4}(\.\d{1,4})?$/.test(t) || Number(t) > 1000) {
    ctx.addIssue({ code: 'custom', message: 'Informe um número entre 0 e 1000, como 110 ou 12,5.' })
    return z.NEVER
  }
  return Number(t)
}))

/** Quantidade em decimal exato (texto "0.12345678"), aceitando vírgula. Vazio = nulo. */
const optionalQuantity = orEmpty(z.string()).pipe(z.string().transform((v, ctx) => {
  if (!v.trim()) return null
  const d = parseDecimal(v)
  if (d === null || d <= 0n) {
    ctx.addIssue({ code: 'custom', message: 'Quantidade inválida. Use vírgula para decimais, como 10 ou 0,5.' })
    return z.NEVER
  }
  return toPlainString(d)
}))

const optionalCents = orEmpty(z.string()).pipe(
  z.string().regex(/^\d{0,12}$/, 'Valor inválido.').transform((v) => (v === '' ? 0 : Number(v))),
)

const optionalTicker = orEmpty(z.string()).pipe(z.string().transform((v, ctx) => {
  const t = v.trim().toUpperCase()
  if (!t) return null
  if (!/^[A-Z0-9][A-Z0-9._-]{0,19}$/.test(t)) {
    ctx.addIssue({ code: 'custom', message: 'Use letras e números, como PETR4 ou BTC.' })
    return z.NEVER
  }
  return t
}))

/** Cadastro/edição de investimento. Na edição, categoria, visibilidade e modo não vêm no formulário. */
export function investmentSchema(category: (typeof categories)[number]) {
  return z.object({
    name: z.string().trim().min(1, 'Dê um nome ao investimento.').max(80, 'Use no máximo 80 caracteres.'),
    category: z.enum(categories, { error: 'Escolha a categoria.' }).optional(),
    visibility: z.enum(['private', 'shared']).optional(),
    valuation_mode: z.enum(['unit_price', 'total_value']).optional(),
    ticker: optionalTicker.refine((t) => t !== null || !tickerRequiredFor.includes(category), 'Informe o código (ticker) do ativo.'),
    institution: optionalText(80),
    holder_id: orEmpty(optionalUuid),
    contracted_rate_pct: optionalRate,
    index_kind: orEmpty(z.string()).pipe(z.string().transform(emptyToNull)).pipe(z.enum(['prefixed', 'cdi', 'ipca', 'selic', 'other']).nullable()),
    maturity_on: optionalDate,
    notes: optionalText(1000),
  })
}

/** Movimento (compra, venda, aporte, resgate, proventos, amortização). */
export function movementSchema(opts: { needsQuantity: boolean }) {
  return z
    .object({
      kind: z.enum(movementKinds, { error: 'Escolha o tipo do movimento.' }),
      occurred_on: isoDate,
      amount_cents: amountCents,
      quantity: optionalQuantity,
      fees_cents: optionalCents,
      tax_cents: optionalCents,
      wallet_id: orEmpty(optionalUuid),
      note: optionalNote,
    })
    .superRefine((v, ctx) => {
      if (opts.needsQuantity && positionKinds.includes(v.kind) && v.quantity === null) {
        ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'Informe a quantidade.' })
      }
    })
}

export const editMovementSchema = z.object({
  occurred_on: isoDate,
  amount_cents: amountCents,
  quantity: optionalQuantity,
  fees_cents: optionalCents,
  tax_cents: optionalCents,
  note: optionalNote,
})

/** Posição inicial opcional ao cadastrar um ativo que já se possui. */
export function initialPositionSchema(opts: { needsQuantity: boolean }) {
  return z
    .object({ occurred_on: isoDate, amount_cents: amountCents, quantity: optionalQuantity })
    .superRefine((v, ctx) => {
      if (opts.needsQuantity && v.quantity === null) {
        ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'Informe a quantidade.' })
      }
    })
}

const valuationDate = isoDate

/** Preço atual por unidade, em reais (decimal), enviado ao banco em centavos exatos. */
export const unitValuationSchema = z.object({
  as_of: valuationDate,
  price: z.string().transform((v, ctx) => {
    const d = parseDecimal(v)
    if (d === null || d <= 0n) {
      ctx.addIssue({ code: 'custom', message: 'Informe o preço, como 38,45.' })
      return z.NEVER
    }
    return reaisToCentsPlain(d)
  }),
})

export const totalValuationSchema = z.object({
  as_of: valuationDate,
  total_cents: z.string().regex(/^\d{1,12}$/, 'Informe o valor.').transform(Number),
})

// Cartões ---------------------------------------------------------------------------------------
const day = z
  .string()
  .regex(/^\d{1,2}$/, 'Escolha o dia.')
  .transform(Number)
  .pipe(z.number().int().min(1, 'Escolha um dia de 1 a 31.').max(31, 'Escolha um dia de 1 a 31.'))

/** Mesma regra do banco (cards_valid_cycle): dias diferentes; vencendo no mesmo mês, fecha até o dia 27. */
export const isValidCardCycle = (closingDay: number, dueDay: number) =>
  closingDay !== dueDay && !(dueDay > closingDay && closingDay > 27)

/** Limite opcional: 0 (campo vazio) vira "sem limite". */
const optionalLimit = orEmpty(z.string()).pipe(
  z.string().regex(/^\d{0,12}$/, 'Valor inválido.').transform((v) => (v === '' || Number(v) === 0 ? null : Number(v))),
)

export const cardSchema = z
  .object({
    name: z.string().trim().min(1, 'Dê um nome ao cartão.').max(60, 'Use no máximo 60 caracteres.'),
    label: optionalText(40),
    closing_day: day,
    due_day: day,
    limit_cents: optionalLimit,
    default_wallet_id: orEmpty(optionalUuid),
    visibility: z.enum(['private', 'shared']).optional(),
  })
  .superRefine((v, ctx) => {
    if (!isValidCardCycle(v.closing_day, v.due_day)) {
      ctx.addIssue({
        code: 'custom',
        path: ['due_day'],
        message: v.closing_day === v.due_day
          ? 'O vencimento precisa ser em dia diferente do fechamento.'
          : 'Vencendo no mesmo mês, o fechamento precisa ser até o dia 27 (em fevereiro os dois cairiam no dia 28).',
      })
    }
  })

const installments = z
  .string()
  .regex(/^\d{1,2}$/, 'Informe o número de parcelas.')
  .transform(Number)
  .pipe(z.number().int().min(1, 'Mínimo de 1 parcela.').max(60, 'Máximo de 60 parcelas.'))

const optionalMonth = orEmpty(z.string()).pipe(
  z.string().transform(emptyToNull).pipe(z.string().regex(/^\d{4}-\d{2}$/, 'Mês inválido.').nullable()),
)

export const cardPurchaseSchema = z
  .object({
    kind: z.enum(['purchase', 'refund'], { error: 'Escolha compra ou estorno.' }),
    description: z.string().trim().min(1, 'Descreva a compra.').max(200, 'Use no máximo 200 caracteres.'),
    amount_cents: amountCents,
    installments_count: orEmpty(z.string()).pipe(z.string().transform((v) => (v === '' ? '1' : v))).pipe(installments),
    purchased_on: isoDate,
    category_id: orEmpty(optionalUuid),
    first_invoice_month: optionalMonth,
    note: orEmpty(optionalNote),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'refund' && v.installments_count !== 1) {
      ctx.addIssue({ code: 'custom', path: ['installments_count'], message: 'Estorno é sempre de uma vez.' })
    }
    if (v.amount_cents < v.installments_count) {
      ctx.addIssue({ code: 'custom', path: ['amount_cents'], message: 'Cada parcela precisa ter pelo menos R$ 0,01.' })
    }
  })

export const cardPaymentSchema = z.object({
  amount_cents: amountCents,
  paid_on: isoDate,
  wallet_id: orEmpty(optionalUuid),
  note: orEmpty(optionalNote),
})
