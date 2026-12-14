import { describe, expect, it } from 'vitest'
import { formatQuantity, formatSigned, formatUnitPrice } from './format'

describe('formatação de investimentos', () => {
  it('quantidade sem zeros à direita', () => {
    expect(formatQuantity('1234.50000000')).toBe('1.234,5')
    expect(formatQuantity('0.12345678')).toBe('0,12345678')
    expect(formatQuantity('0')).toBe('0')
  })
  it('preço unitário com 2 a 4 casas', () => {
    expect(formatUnitPrice('2500.00000000')).toBe('R$ 25,00')
    expect(formatUnitPrice('2533.33333333')).toBe('R$ 25,3333')
    expect(formatUnitPrice('3845')).toBe('R$ 38,45')
    expect(formatUnitPrice(null)).toBe('—')
  })
  it('resultado com sinal', () => {
    expect(formatSigned(1000)).toBe('+R$ 10,00')
    expect(formatSigned(-500)).toBe('−R$ 5,00')
    expect(formatSigned(0)).toBe('R$ 0,00')
  })
})
