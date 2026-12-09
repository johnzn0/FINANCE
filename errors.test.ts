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
