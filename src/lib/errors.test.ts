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
  it('traduz erros da recuperação de senha pelo código do Supabase', () => {
    expect(friendlyError({ code: 'same_password', message: 'New password should be different from the old password.' })).toMatch(
      /diferente da senha atual/,
    )
    expect(friendlyError({ code: 'weak_password', message: 'Password is known to be weak' })).toMatch(/fraca/)
    expect(friendlyError({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' })).toMatch(/Aguarde alguns minutos/)
    expect(friendlyError({ message: 'For security purposes, you can only request this after 42 seconds.' })).toMatch(/aguarde alguns segundos/)
    expect(friendlyError({ message: 'Auth session missing!' })).toMatch(/expirou/)
  })
  it('código desconhecido cai na tradução pela mensagem', () => {
    expect(friendlyError({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('E-mail ou senha incorretos.')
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
