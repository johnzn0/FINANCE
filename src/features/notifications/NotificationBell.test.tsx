import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { NotificationBell } from './NotificationBell'

let data: { unread: boolean }[] | undefined
vi.mock('./hooks', () => ({ useNotifications: () => ({ data }) }))
const bell = (path = '/') => {
  render(<MemoryRouter initialEntries={[path]}><NotificationBell /></MemoryRouter>)
  return screen.getByRole('link')
}

describe('sino', () => {
  it('sem avisos novos (ou sem resposta do servidor): só o sino, sem número', () => {
    data = undefined
    const link = bell()
    expect(link).toHaveAccessibleName('Avisos')
    expect(link).toHaveAttribute('href', '/avisos')
    expect(link).toHaveTextContent('')
  })
  it('conta os não lidos e diz o número a leitores de tela', () => {
    data = [{ unread: true }, { unread: false }, { unread: true }]
    const link = bell()
    expect(link).toHaveAccessibleName('Avisos, 2 não lidos')
    expect(link).toHaveTextContent('2')
  })
  it('singular, e a tela aberta fica marcada', () => {
    data = [{ unread: true }]
    const link = bell('/avisos')
    expect(link).toHaveAccessibleName('Avisos, 1 não lido')
    expect(link).toHaveAttribute('aria-current', 'page')
  })
})
