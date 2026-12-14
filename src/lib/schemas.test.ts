import { describe, expect, it } from 'vitest'
import {
  familyNameSchema,
  forgotPasswordSchema,
  formatInviteCode,
  inviteCodeSchema,
  loginSchema,
  newPassword,
  parseForm,
  resetPasswordSchema,
  signUpSchema,
  walletSchema,
} from './schemas'

function form(fields: Record<string, string>): HTMLFormElement {
  const el = document.createElement('form')
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input')
    input.name = name
    input.value = value
    el.appendChild(input)
  }
  return el
}

describe('schemas', () => {
  it('login normaliza o e-mail e exige senha', () => {
    expect(loginSchema.parse({ email: '  ANA@Exemplo.com ', password: 'x' }).email).toBe('ana@exemplo.com')
    expect(loginSchema.safeParse({ email: 'ana', password: 'x' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false)
  })

  it('cadastro exige senha com 8+ caracteres e nome', () => {
    expect(signUpSchema.safeParse({ name: 'Ana', email: 'a@b.co', password: '1234567' }).success).toBe(false)
    expect(signUpSchema.safeParse({ name: '  ', email: 'a@b.co', password: '12345678' }).success).toBe(false)
    expect(signUpSchema.safeParse({ name: 'Ana', email: 'a@b.co', password: '12345678' }).success).toBe(true)
  })

  it('nome do núcleo é aparado e limitado', () => {
    expect(familyNameSchema.parse({ name: '  Família Silva ' }).name).toBe('Família Silva')
    expect(familyNameSchema.safeParse({ name: 'x'.repeat(81) }).success).toBe(false)
  })

  it('código de convite aceita formatação livre e exige 12 caracteres', () => {
    expect(inviteCodeSchema.parse({ code: 'ab12-cd34 ef56' }).code).toBe('AB12CD34EF56')
    expect(inviteCodeSchema.safeParse({ code: 'ABC' }).success).toBe(false)
  })

  it('carteira exige tipo válido', () => {
    expect(walletSchema.safeParse({ name: 'Vale', kind: 'meal_voucher' }).success).toBe(true)
    expect(walletSchema.safeParse({ name: 'Vale', kind: 'bitcoin' }).success).toBe(false)
  })

  it('parseForm devolve a primeira mensagem de cada campo', () => {
    const result = parseForm(signUpSchema, form({ name: '', email: 'ruim', password: '123' }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(['email', 'name', 'password'])
      expect(result.errors.email).toBe('Informe um e-mail válido.')
    }
  })

  it('formatInviteCode agrupa de 4 em 4', () => {
    expect(formatInviteCode('AB12CD34EF56')).toBe('AB12-CD34-EF56')
  })
})

import { editTransactionSchema, transactionSchema, transferSchema } from './schemas'

const W1 = '11111111-1111-4111-8111-111111111111'
const W2 = '22222222-2222-4222-8222-222222222222'

describe('lançamentos', () => {
  const base = { kind: 'expense', amount_cents: '3500', description: ' Almoço ', wallet_id: W1, category_id: '', occurred_on: '2026-12-03', note: '' }

  it('aceita um lançamento válido, apara texto e converte vazios em nulo', () => {
    const r = transactionSchema.parse(base)
    expect(r).toEqual({ kind: 'expense', amount_cents: 3500, description: 'Almoço', wallet_id: W1, category_id: null, occurred_on: '2026-12-03', note: null })
  })

  it('recusa valor zero, descrição vazia, carteira inválida e tipo desconhecido', () => {
    expect(transactionSchema.safeParse({ ...base, amount_cents: '0' }).success).toBe(false)
    expect(transactionSchema.safeParse({ ...base, amount_cents: '' }).success).toBe(false)
    expect(transactionSchema.safeParse({ ...base, description: '   ' }).success).toBe(false)
    expect(transactionSchema.safeParse({ ...base, wallet_id: 'abc' }).success).toBe(false)
    expect(transactionSchema.safeParse({ ...base, kind: 'transfer_in' }).success).toBe(false)
  })

  it('recusa datas impossíveis ou anteriores a 2000', () => {
    expect(transactionSchema.safeParse({ ...base, occurred_on: '2026-02-30' }).success).toBe(false)
    expect(transactionSchema.safeParse({ ...base, occurred_on: '1999-12-31' }).success).toBe(false)
    expect(transactionSchema.safeParse({ ...base, occurred_on: '' }).success).toBe(false)
  })

  it('edição não exige tipo nem carteira', () => {
    expect(editTransactionSchema.safeParse({ amount_cents: '100', description: 'x', category_id: '', occurred_on: '2026-12-03', note: '' }).success).toBe(true)
  })

  it('transferência exige origem diferente do destino', () => {
    const t = { from_wallet_id: W1, to_wallet_id: W2, amount_cents: '1000', occurred_on: '2026-12-03', note: '' }
    expect(transferSchema.safeParse(t).success).toBe(true)
    const same = transferSchema.safeParse({ ...t, to_wallet_id: W1 })
    expect(same.success).toBe(false)
    if (!same.success) expect(same.error.issues[0]?.path).toEqual(['to_wallet_id'])
  })

  it('senha nova: uma regra só (8 a 72 caracteres), a mesma no cadastro e na redefinição', () => {
    expect(newPassword.safeParse('1234567').success).toBe(false)
    expect(newPassword.safeParse('12345678').success).toBe(true)
    expect(newPassword.safeParse('x'.repeat(72)).success).toBe(true)
    expect(newPassword.safeParse('x'.repeat(73)).success).toBe(false)
    for (const pw of ['1234567', '12345678', 'x'.repeat(73)]) {
      const signUp = signUpSchema.safeParse({ name: 'Ana', email: 'a@b.co', password: pw }).success
      const reset = resetPasswordSchema.safeParse({ password: pw, password_confirm: pw }).success
      expect(reset).toBe(signUp)
    }
  })

  it('redefinição exige confirmação igual e aponta o erro no campo de confirmação', () => {
    const result = parseForm(resetPasswordSchema, form({ password: 'senha-nova-1', password_confirm: 'senha-nova-2' }))
    expect(result).toEqual({ ok: false, errors: { password_confirm: 'As senhas não são iguais.' } })
    expect(resetPasswordSchema.safeParse({ password: 'senha-nova-1', password_confirm: 'senha-nova-1' }).success).toBe(true)
  })

  it('esqueci a senha normaliza o e-mail', () => {
    expect(forgotPasswordSchema.parse({ email: ' Ana@Exemplo.COM ' }).email).toBe('ana@exemplo.com')
    expect(forgotPasswordSchema.safeParse({ email: 'ana' }).success).toBe(false)
  })
})
