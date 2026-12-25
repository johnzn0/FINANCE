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

describe('TransactionRow: cores e observação', () => {
  const amount = () => screen.getByText(/R\$/)
  it('despesa em vermelho, receita em verde, transferência e investimento neutros', () => {
    const { unmount } = row({ kind: 'expense' })
    expect(amount()).toHaveClass('text-coral')
    unmount()
    const r2 = row({ kind: 'income' })
    expect(amount()).toHaveClass('text-ledger')
    r2.unmount()
    for (const kind of ['transfer_out', 'transfer_in', 'investment_out', 'card_payment'] as const) {
      const r = row({ kind })
      expect(amount()).toHaveClass('text-sky')
      expect(amount()).not.toHaveClass('text-coral')
      r.unmount()
    }
  })
  it('mostra a observação abaixo de categoria · carteira', () => {
    row({ note: 'Dividido com a Bia' })
    const note = screen.getByText('Dividido com a Bia')
    expect(note).toHaveClass('line-clamp-2', 'text-fog')
    expect(note.previousElementSibling?.textContent).toMatch(/Conta principal/)
  })
  it('observação vazia ou só com espaços não aparece', () => {
    const { container, unmount } = row({ note: '   ' })
    expect(container.querySelectorAll('p')).toHaveLength(2)
    unmount()
    const r = row({ note: '' })
    expect(r.container.querySelectorAll('p')).toHaveLength(2)
  })
})

describe('TransactionRow: leitura no celular', () => {
  it('categoria e carteira quebram linha em vez de cortar', () => {
    row({})
    expect(screen.getByText(/Conta principal/)).not.toHaveClass('truncate')
  })
})
