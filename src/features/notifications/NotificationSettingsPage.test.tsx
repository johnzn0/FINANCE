import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotificationPreferences } from '@/types/domain'
import { NotificationSettingsPage } from './NotificationSettingsPage'

const save = vi.fn()
const base: NotificationPreferences = { invoiceClosing: true, invoiceDue: true, invoiceDueDays: 3, invoiceOverdue: true }
const query = { data: base as NotificationPreferences | undefined, isPending: false, isError: false, error: null as Error | null, isFetching: false, refetch: vi.fn() }
let saveError: Error | null = null
vi.mock('./hooks', () => ({
  useNotificationPreferences: () => query,
  useSaveNotificationPreferences: () => ({ mutate: save, isError: saveError !== null, error: saveError }),
}))
const show = () => render(<MemoryRouter><NotificationSettingsPage /></MemoryRouter>)

beforeEach(() => {
  save.mockClear()
  saveError = null
  Object.assign(query, { data: base, isPending: false, isError: false, error: null })
})

describe('Conta → Notificações', () => {
  it('cada chave salva na hora, mantendo as outras escolhas', () => {
    show()
    expect(screen.getAllByRole('switch').map((s) => [s.getAttribute('aria-label'), s.getAttribute('aria-checked')])).toEqual([
      ['Fatura fechando', 'true'], ['Fatura vencendo', 'true'], ['Fatura vencida', 'true'],
    ])
    fireEvent.click(screen.getByRole('switch', { name: 'Fatura fechando' }))
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...base, invoiceClosing: false })
  })

  it('antecedência só aparece com "Fatura vencendo" ligada', () => {
    show()
    expect(screen.getByRole('radio', { name: '3 dias antes' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: '5 dias antes' }))
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...base, invoiceDueDays: 5 })
  })

  it('com "Fatura vencendo" desligada, a antecedência some', () => {
    query.data = { ...base, invoiceDue: false }
    show()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })

  it('erro ao salvar aparece; erro ao carregar não mostra chaves', () => {
    saveError = new Error('Failed to fetch')
    const { unmount } = show()
    expect(screen.getByRole('alert')).toHaveTextContent('Sem conexão com o servidor')
    unmount()
    saveError = null
    Object.assign(query, { data: undefined, isError: true, error: new Error('Failed to fetch') })
    show()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})
