import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/types/domain'
import { TransactionRow } from './TransactionRow'

const base: Transaction = {
  id: 't1', walletId: 'w1', kind: 'expense', amountCents: 3500, description: 'Almoço', note: null,
  categoryId: null, occurredOn: '2020-01-01', transferGroupId: null, createdBy: 'u1',
}
const row = (t: Partial<Transaction>) => render(<ul><TransactionRow transaction={{ ...base, ...t }} walletName="Conta principal" /></ul>)

describe('TransactionRow', () => {
  it('lançamento futuro aparece como agendado; passado não', () => {
    row({ occurredOn: '2099-01-01' })
    expect(screen.getByText(/agendado/)).toBeInTheDocument()
  })
  it('lançamento passado não é marcado como agendado', () => {
    row({})
    expect(screen.queryByText(/agendado/)).not.toBeInTheDocument()
  })
  it('aporte aparece como saída neutra e resgate como entrada, com o tipo no lugar da categoria', () => {
    const { unmount } = row({ kind: 'investment_out', description: 'Aporte em CDB' })
    expect(screen.getByText(/Aporte em investimento/)).toBeInTheDocument()
    expect(screen.getByText(/−/)).toBeInTheDocument()
    unmount()
    row({ kind: 'investment_in', description: 'Resgate de CDB' })
    expect(screen.getByText(/Resgate de investimento/)).toBeInTheDocument()
    expect(screen.getByText(/\+/)).toBeInTheDocument()
  })
})
