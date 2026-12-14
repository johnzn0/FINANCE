import { describe, expect, it } from 'vitest'
import { monthTotals } from './totals'

describe('monthTotals', () => {
  it('soma parcelas do cartão como despesa e NÃO soma o pagamento da fatura (sem contar duas vezes)', () => {
    const txs = [
      { kind: 'income' as const, amountCents: 500000 },
      { kind: 'expense' as const, amountCents: 10000 },
      { kind: 'card_payment' as const, amountCents: 30000 },
      { kind: 'investment_out' as const, amountCents: 99999 },
      { kind: 'transfer_out' as const, amountCents: 77777 },
    ]
    const card = [
      { kind: 'purchase' as const, amountCents: 20000 },
      { kind: 'purchase' as const, amountCents: 10000 },
    ]
    expect(monthTotals(txs, card)).toEqual({ income: 500000, expense: 40000, cardExpense: 30000 })
  })

  it('estorno no cartão reduz a despesa do mês', () => {
    expect(monthTotals([], [{ kind: 'purchase', amountCents: 10000 }, { kind: 'refund', amountCents: 2500 }])).toEqual({ income: 0, expense: 7500, cardExpense: 7500 })
  })

  it('sem cartão, fica igual ao cálculo antigo', () => {
    expect(monthTotals([{ kind: 'expense', amountCents: 123 }])).toEqual({ income: 0, expense: 123, cardExpense: 0 })
  })
})
