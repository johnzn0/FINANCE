import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { THEME_KEY } from '@/lib/theme'
import { ThemePicker } from './ThemePicker'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})
afterEach(() => vi.restoreAllMocks())

describe('ThemePicker', () => {
  it('três opções num grupo "Aparência", com o escuro marcado por padrão', () => {
    render(<ThemePicker />)
    expect(screen.getByRole('group', { name: 'Aparência' })).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked()
    expect(screen.getByText('Vale só neste aparelho.')).toBeInTheDocument()
  })
  it('trocar aplica data-theme e grava no aparelho', () => {
    render(<ThemePicker />)
    fireEvent.click(screen.getByRole('radio', { name: 'Rosa' }))
    expect(document.documentElement.dataset.theme).toBe('pink')
    expect(localStorage.getItem(THEME_KEY)).toBe('pink')
    expect(screen.getByRole('radio', { name: 'Rosa' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Branco' }))
    expect(document.documentElement.dataset.theme).toBe('light')
  })
  it('tema inválido guardado cai no escuro', () => {
    localStorage.setItem(THEME_KEY, 'verde-limão')
    render(<ThemePicker />)
    expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked()
  })
  it('localStorage indisponível não quebra: o tema ainda é aplicado na página', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('SecurityError') })
    render(<ThemePicker />)
    fireEvent.click(screen.getByRole('radio', { name: 'Branco' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(screen.getByRole('radio', { name: 'Branco' })).toBeChecked()
  })
})
