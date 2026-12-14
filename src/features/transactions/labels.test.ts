import { describe, expect, it } from 'vitest'
import { isCardPayment, isInflow, isInvestmentFlow, isNeutral, isTransfer, kindText } from './labels'

describe('tipos de lançamento', () => {
  it('aporte sai, resgate entra, e nenhum dos dois é receita ou despesa', () => {
    expect(isInflow({ kind: 'investment_in' })).toBe(true)
    expect(isInflow({ kind: 'investment_out' })).toBe(false)
    expect(isNeutral({ kind: 'investment_in' })).toBe(true)
    expect(isNeutral({ kind: 'investment_out' })).toBe(true)
    expect(isNeutral({ kind: 'income' })).toBe(false)
    expect(isNeutral({ kind: 'expense' })).toBe(false)
  })

  it('transferência continua sendo transferência, e investimento não', () => {
    expect(isTransfer({ kind: 'transfer_in' })).toBe(true)
    expect(isTransfer({ kind: 'investment_out' })).toBe(false)
    expect(isInvestmentFlow({ kind: 'investment_out' })).toBe(true)
  })

  it('pagamento de fatura sai da carteira, mas é neutro (as parcelas já foram despesa)', () => {
    expect(isCardPayment({ kind: 'card_payment' })).toBe(true)
    expect(isNeutral({ kind: 'card_payment' })).toBe(true)
    expect(isInflow({ kind: 'card_payment' })).toBe(false)
    expect(isTransfer({ kind: 'card_payment' })).toBe(false)
    expect(kindText.card_payment).toBe('Pagamento de fatura')
  })

  it('todo tipo tem rótulo', () => {
    for (const k of ['income', 'expense', 'transfer_in', 'transfer_out', 'investment_out', 'investment_in', 'card_payment'] as const) {
      expect(kindText[k]).toBeTruthy()
    }
  })
})
