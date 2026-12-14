import { z } from 'zod'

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
