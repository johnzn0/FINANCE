import { fireEvent, render, screen } from '@testing-library/react'
import { CreditCard } from 'lucide-react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AccountMenu } from './AccountMenu'

const renderMenu = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<AccountMenu initial="A" extra={[{ to: '/cartoes', label: 'Cartões', icon: CreditCard, enabled: true }]} />} />
        <Route path="/familia" element={<p>página da família</p>} />
      </Routes>
    </MemoryRouter>,
  )

describe('AccountMenu', () => {
  it('começa fechado e abre com Cartões, Família e Conta', () => {
    renderMenu()
    const button = screen.getByRole('button', { name: 'Menu da conta' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'Família' })).not.toBeInTheDocument()
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Cartões' })).toHaveAttribute('href', '/cartoes')
    expect(screen.getByRole('link', { name: 'Família' })).toHaveAttribute('href', '/familia')
    expect(screen.getByRole('link', { name: 'Conta' })).toHaveAttribute('href', '/conta')
  })

  it('fecha com Esc e ao clicar fora', () => {
    renderMenu()
    const button = screen.getByRole('button', { name: 'Menu da conta' })
    fireEvent.click(button)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('link', { name: 'Família' })).not.toBeInTheDocument()
    fireEvent.click(button)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('link', { name: 'Família' })).not.toBeInTheDocument()
  })

  it('fecha ao navegar para um destino', () => {
    renderMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Menu da conta' }))
    fireEvent.click(screen.getByRole('link', { name: 'Família' }))
    expect(screen.getByText('página da família')).toBeInTheDocument()
  })
})
