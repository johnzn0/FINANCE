import { describe, expect, it } from 'vitest'
import { defaultMode, isCapitalIn, isFixedIncome, isIncomeKind, isPositionKind, modeIsChoosable, movementKindsFor, tickerRequired, usesTicker } from './labels'

describe('investimentos: regras de interface por categoria', () => {
  it('modo padrão: quantidade para ativos negociados, valor para renda fixa', () => {
    expect(defaultMode('stock')).toBe('unit_price')
    expect(defaultMode('crypto')).toBe('unit_price')
    expect(defaultMode('cdb_rdb')).toBe('total_value')
    expect(defaultMode('treasury')).toBe('total_value')
    expect(modeIsChoosable('fund')).toBe(true)
    expect(modeIsChoosable('cdb_rdb')).toBe(false)
  })

  it('não oferece campos que não fazem sentido', () => {
    expect(usesTicker('cdb_rdb')).toBe(false)
    expect(usesTicker('fund')).toBe(true)
    expect(tickerRequired('stock')).toBe(true)
    expect(tickerRequired('treasury')).toBe(false)
    expect(isFixedIncome('lci_lca')).toBe(true)
    expect(isFixedIncome('stock')).toBe(false)
  })

  it('tipos de movimento por categoria e modo', () => {
    expect(movementKindsFor('stock', 'unit_price')).toEqual(['buy', 'sell', 'dividend', 'jcp'])
    expect(movementKindsFor('fii', 'unit_price')).toContain('amortization')
    expect(movementKindsFor('cdb_rdb', 'total_value')).toEqual(['contribution', 'redemption', 'fixed_income_interest'])
    expect(movementKindsFor('crypto', 'unit_price')).toEqual(['buy', 'sell'])
    expect(movementKindsFor('fund', 'unit_price')).toContain('buy')
    expect(movementKindsFor('fund', 'total_value')).toContain('contribution')
  })

  it('classificação dos tipos', () => {
    expect(isIncomeKind('jcp')).toBe(true)
    expect(isIncomeKind('amortization')).toBe(false) // amortização não é rendimento
    expect(isPositionKind('sell')).toBe(true)
    expect(isPositionKind('dividend')).toBe(false)
    expect(isCapitalIn('contribution')).toBe(true)
    expect(isCapitalIn('redemption')).toBe(false)
  })
})
