import { describe, expect, it } from 'vitest'
import { cardPaymentSchema, cardPurchaseSchema, cardSchema, isValidCardCycle } from './schemas'

const UUID = '11111111-1111-4111-8111-111111111111'

describe('schemas do cartão', () => {
  it('ciclo segue a regra do banco', () => {
    expect(isValidCardCycle(25, 5)).toBe(true)
    expect(isValidCardCycle(3, 10)).toBe(true)
    expect(isValidCardCycle(27, 31)).toBe(true)
    expect(isValidCardCycle(28, 31)).toBe(false)
    expect(isValidCardCycle(10, 10)).toBe(false)
  })

  it('cartão: limite vazio vira sem limite; ciclo inválido aponta o vencimento', () => {
    const ok = cardSchema.parse({ name: ' Nubank ', label: '', closing_day: '25', due_day: '5', limit_cents: '0', default_wallet_id: '' })
    expect(ok).toMatchObject({ name: 'Nubank', label: null, closing_day: 25, due_day: 5, limit_cents: null, default_wallet_id: null })
    const bad = cardSchema.safeParse({ name: 'X', label: '', closing_day: '10', due_day: '10', limit_cents: '', default_wallet_id: '' })
    expect(bad.success).toBe(false)
    expect(bad.error?.issues[0]?.path).toEqual(['due_day'])
  })

  it('compra: parcelas 1–60, cada uma com ao menos 1 centavo; estorno é de uma vez', () => {
    const base = { kind: 'purchase', description: 'TV', amount_cents: '120000', installments_count: '10', purchased_on: '2026-12-01', category_id: '', first_invoice_month: '', note: '' }
    expect(cardPurchaseSchema.parse(base)).toMatchObject({ installments_count: 10, amount_cents: 120000, first_invoice_month: null })
    expect(cardPurchaseSchema.parse({ ...base, installments_count: '' }).installments_count).toBe(1)
    expect(cardPurchaseSchema.safeParse({ ...base, installments_count: '61' }).success).toBe(false)
    expect(cardPurchaseSchema.safeParse({ ...base, amount_cents: '5' }).success).toBe(false)
    expect(cardPurchaseSchema.safeParse({ ...base, kind: 'refund' }).success).toBe(false)
    expect(cardPurchaseSchema.safeParse({ ...base, kind: 'refund', installments_count: '1' }).success).toBe(true)
    expect(cardPurchaseSchema.safeParse({ ...base, first_invoice_month: '2027-1' }).success).toBe(false)
    expect(cardPurchaseSchema.parse({ ...base, first_invoice_month: '2027-01' }).first_invoice_month).toBe('2027-01')
  })

  it('pagamento: valor positivo; carteira opcional', () => {
    expect(cardPaymentSchema.parse({ amount_cents: '1000', paid_on: '2026-12-10', wallet_id: '', note: '' })).toMatchObject({ wallet_id: null })
    expect(cardPaymentSchema.parse({ amount_cents: '1000', paid_on: '2026-12-10', wallet_id: UUID, note: '' }).wallet_id).toBe(UUID)
    expect(cardPaymentSchema.safeParse({ amount_cents: '0', paid_on: '2026-12-10', wallet_id: '', note: '' }).success).toBe(false)
  })
})
