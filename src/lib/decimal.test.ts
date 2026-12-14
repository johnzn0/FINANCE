import { describe, expect, it } from 'vitest'
import { decFromApi, divToCents, formatDecimal, mulToCents, parseDecimal, reaisToCentsPlain, toPlainString } from './decimal'

describe('parseDecimal', () => {
  it('lê formatos brasileiros e simples', () => {
    expect(parseDecimal('10')).toBe(1_000_000_000n)
    expect(parseDecimal('0,5')).toBe(50_000_000n)
    expect(parseDecimal('1.234,5678')).toBe(123_456_780_000n)
    expect(parseDecimal('0.12345678')).toBe(12_345_678n)
    expect(parseDecimal(' 2,25 ')).toBe(225_000_000n)
  })

  it('"1.234" sem vírgula é milhar; "0.123" é decimal', () => {
    expect(parseDecimal('1.234')).toBe(123_400_000_000n)
    expect(parseDecimal('0.123')).toBe(12_300_000n)
    expect(parseDecimal('12.5')).toBe(1_250_000_000n)
  })

  it('recusa lixo, mais de 8 casas e números gigantes', () => {
    for (const bad of ['', 'abc', '1,2,3', '1..2', '0,123456789', '12345678901234567', '-1', '1e5', '1.2.3']) {
      expect(parseDecimal(bad)).toBeNull()
    }
  })
})

describe('exatidão', () => {
  it('ida e volta sem erro de ponto flutuante', () => {
    const d = parseDecimal('0,12345678')!
    expect(toPlainString(d)).toBe('0.12345678')
    expect(decFromApi('0.12345678')).toBe(d)
    expect(decFromApi(12.5)).toBe(1_250_000_000n)
    expect(decFromApi(null)).toBe(0n)
    // 0,1 + 0,2 em float dá 0,30000000000000004; aqui é exato
    expect(toPlainString(parseDecimal('0,1')! + parseDecimal('0,2')!)).toBe('0.30000000')
  })

  it('formata em português sem zeros à direita', () => {
    expect(formatDecimal(parseDecimal('1234,5')!)).toBe('1.234,5')
    expect(formatDecimal(parseDecimal('10')!)).toBe('10')
    expect(formatDecimal(parseDecimal('0,12345678')!)).toBe('0,12345678')
    expect(formatDecimal(parseDecimal('0,12345678')!, 4)).toBe('0,1234')
  })

  it('quantidade × preço e total ÷ quantidade arredondam o centavo para cima no meio', () => {
    expect(mulToCents(parseDecimal('10')!, 2500)).toBe(25_000)
    expect(mulToCents(parseDecimal('0,5')!, 3)).toBe(2) // 1,5 → 2
    expect(mulToCents(parseDecimal('3')!, 3333)).toBe(9_999)
    expect(divToCents(10_000, parseDecimal('3')!)).toBe(3_333)
    expect(divToCents(20_000, parseDecimal('8')!)).toBe(2_500)
    expect(divToCents(100, 0n)).toBe(0)
  })

  it('preço em reais vira centavos exatos como texto', () => {
    expect(reaisToCentsPlain(parseDecimal('38,45')!)).toBe('3845.00000000')
    expect(reaisToCentsPlain(parseDecimal('0,0005')!)).toBe('0.05000000')
  })
})
