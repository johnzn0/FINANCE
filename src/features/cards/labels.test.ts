import { describe, expect, it } from 'vitest'
import { canManage, canWrite, installmentText, openMonthText, signedExpense, statusLabel, statusTone } from './labels'

describe('rótulos do cartão', () => {
  it('parcela: n/N, à vista ou estorno', () => {
    expect(installmentText({ kind: 'purchase', number: 2, count: 10 })).toBe('2/10')
    expect(installmentText({ kind: 'purchase', number: 1, count: 1 })).toBe('À vista')
    expect(installmentText({ kind: 'refund', number: 1, count: 1 })).toBe('Estorno')
  })

  it('estorno reduz a despesa', () => {
    expect(signedExpense({ kind: 'purchase', amountCents: 500 })).toBe(500)
    expect(signedExpense({ kind: 'refund', amountCents: 500 })).toBe(-500)
  })

  it('todo status tem rótulo; vencida chama atenção, paga e credora não', () => {
    for (const s of ['open', 'closed', 'partially_paid', 'paid', 'overdue', 'credit', 'empty'] as const) expect(statusLabel[s]).toBeTruthy()
    expect(statusTone('overdue')).toBe('bad')
    expect(statusTone('partially_paid', true)).toBe('bad')
    expect(statusTone('paid')).toBe('good')
    expect(statusTone('open')).toBe('neutral')
  })

  it('permissões: ver (1), lançar/pagar (2), gerenciar (3)', () => {
    expect(canWrite({ accessLevel: 1 })).toBe(false)
    expect(canWrite({ accessLevel: 2 })).toBe(true)
    expect(canManage({ accessLevel: 2 })).toBe(false)
    expect(canManage({ accessLevel: 3 })).toBe(true)
  })

  it('mês da fatura aberta não derruba a tela se o resumo faltar', () => {
    expect(openMonthText('2027-02')).toBe('fevereiro de 2027')
    expect(openMonthText('')).toBe('atual')
  })
})
