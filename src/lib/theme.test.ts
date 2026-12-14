import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, readTheme, saveTheme, THEME_KEY } from './theme'

beforeEach(() => {
  localStorage.clear()
  document.head.innerHTML = '<meta name="theme-color" content="#0a1424"><meta name="color-scheme" content="dark">'
  delete document.documentElement.dataset.theme
})
afterEach(() => vi.restoreAllMocks())

describe('theme', () => {
  it('padrão é o escuro; valor inválido também cai no escuro', () => {
    expect(readTheme()).toBe('dark')
    localStorage.setItem(THEME_KEY, 'neon')
    expect(readTheme()).toBe('dark')
  })
  it('grava e lê o tema', () => {
    saveTheme('pink')
    expect(localStorage.getItem(THEME_KEY)).toBe('pink')
    expect(readTheme()).toBe('pink')
  })
  it('aplica data-theme, theme-color e color-scheme', () => {
    applyTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#f3f6fb')
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'light')
    applyTheme('pink')
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#fdeef4')
    applyTheme('dark')
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#0a1424')
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark')
  })
  it('localStorage indisponível não quebra', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceeded') })
    expect(readTheme()).toBe('dark')
    expect(() => saveTheme('light')).not.toThrow()
  })
})
