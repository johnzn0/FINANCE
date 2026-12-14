import { describe, expect, it } from 'vitest'
import { friendlyError } from './errors'

describe('friendlyError', () => {
  it('traduz códigos do banco', () => {
    expect(friendlyError({ message: 'invalid_invite' })).toMatch(/Código inválido/)
    expect(friendlyError(new Error('wallet_name_taken'))).toMatch(/já tem uma carteira/)
  })
  it('traduz erros de login', () => {
    expect(friendlyError({ message: 'Invalid login credentials' })).toBe('E-mail ou senha incorretos.')
  })
  it('não vaza detalhes técnicos em erros desconhecidos', () => {
    const text = friendlyError({ message: 'relation "x" does not exist at line 3' })
    expect(text).toBe('Algo deu errado. Tente de novo em instantes.')
  })
})

describe('erros do módulo de investimentos', () => {
  it('traduz códigos de investimento e de movimento', () => {
    expect(friendlyError({ message: 'insufficient_quantity' })).toMatch(/quantidade/)
    expect(friendlyError({ message: 'voucher_not_allowed_for_investments' })).toMatch(/vale-alimentação/)
    expect(friendlyError({ message: 'linked_to_investment' })).toMatch(/movimento de investimento/)
    expect(friendlyError({ message: 'investment_not_found' })).toMatch(/não existe/)
  })
})
