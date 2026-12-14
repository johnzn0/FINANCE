import { describe, expect, it } from 'vitest'
import { formatCents } from './money'

describe('formatCents', () => {
  it('formata centavos em reais', () => {
    expect(formatCents(0)).toBe('R$ 0,00')
    expect(formatCents(1)).toBe('R$ 0,01')
    expect(formatCents(123456)).toBe('R$ 1.234,56')
  })

  it('mostra o sinal de saldo negativo', () => {
    expect(formatCents(-1050)).toBe('-R$ 10,50')
  })

  it('recusa valores que não sejam inteiros (nada de float no dinheiro)', () => {
    expect(() => formatCents(10.5)).toThrow(RangeError)
    expect(() => formatCents(Number.NaN)).toThrow(RangeError)
  })
})

import { balanceTone, centsFromInput } from './money'

describe('centsFromInput (campo de valor estilo banco)', () => {
  it('os dígitos entram pela direita dos centavos', () => {
    expect(centsFromInput('')).toBe(0)
    expect(centsFromInput('3')).toBe(3)
    expect(centsFromInput('35')).toBe(35)
    expect(centsFromInput('3500')).toBe(3500)
  })

  it('aceita o texto já formatado e colagens com R$, pontos e vírgula', () => {
    expect(centsFromInput('R$ 0,003')).toBe(3)
    expect(centsFromInput('R$ 1.234,56')).toBe(123456)
    expect(centsFromInput('R$ 0,0')).toBe(0)
  })

  it('apagar o último dígito desloca para a direita', () => {
    expect(centsFromInput('R$ 1,2')).toBe(12) // era R$ 1,23
  })

  it('limita a 12 dígitos (R$ 9.999.999.999,99)', () => {
    expect(centsFromInput('99999999999999')).toBe(999999999999)
  })
})

describe('balanceTone (cor do saldo)', () => {
  it('positivo verde, negativo vermelho, zero na cor normal', () => {
    expect(balanceTone(1)).toBe('text-ledger')
    expect(balanceTone(-1)).toBe('text-coral')
    expect(balanceTone(0)).toBe('text-foam')
  })
})
