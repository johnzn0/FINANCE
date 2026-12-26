import { describe, expect, it } from 'vitest'
import { addDays, addMonths, currentMonth, dayLabel, daysBetween, monthBounds, monthLabel, todayISO, formatDateShort } from './dates'

describe('datas', () => {
  it('todayISO usa o calendário local, mesmo perto da meia-noite', () => {
    expect(todayISO(new Date(2026, 11, 5, 23, 59, 59))).toBe('2026-12-05')
    expect(todayISO(new Date(2026, 0, 1, 0, 0, 1))).toBe('2026-01-01')
    expect(currentMonth(new Date(2026, 11, 31, 22, 0))).toBe('2026-12')
  })

  it('addMonths atravessa anos nos dois sentidos', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-12', -12)).toBe('2025-12')
  })

  it('daysBetween conta dias de calendário, com sinal', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
    expect(daysBetween('2026-12-10', '2026-12-10')).toBe(0)
    expect(daysBetween('2026-12-17', '2026-12-10')).toBe(-7)
  })

  it('monthBounds devolve [primeiro dia, primeiro dia do mês seguinte)', () => {
    expect(monthBounds('2026-12')).toEqual({ from: '2026-12-01', to: '2027-01-01' })
    expect(monthBounds('2026-02')).toEqual({ from: '2026-02-01', to: '2026-03-01' })
  })

  it('addDays respeita meses curtos e ano bissexto', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('rótulos em português', () => {
    expect(monthLabel('2026-12')).toBe('dezembro de 2026')
    expect(dayLabel('2026-12-10', '2026-12-10')).toBe('Hoje')
    expect(dayLabel('2026-12-09', '2026-12-10')).toBe('Ontem')
    expect(dayLabel('2026-12-05', '2026-12-10')).toBe('sábado, 5 de dezembro')
    expect(dayLabel('2025-12-05', '2026-12-10')).toContain('2025')
  })
})

describe('formatDateShort', () => {
  it('omite o ano quando é o ano de hoje', () => {
    expect(formatDateShort('2026-12-05', '2026-12-14')).toBe('05/12')
    expect(formatDateShort('2027-01-05', '2026-12-14')).toBe('05/01/2027')
  })
})
