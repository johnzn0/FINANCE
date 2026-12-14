import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Investment, Position } from '@/types/domain'
import { InvestmentCard } from './InvestmentCard'

const emptyPosition: Position = {
  quantity: '0', costBasisCents: 0, capitalInCents: 0, capitalOutCents: 0, amortizationCents: 0,
  realizedResultCents: 0, incomeReceivedCents: 0, movementsCount: 0, avgPriceCents: null, marketValueCents: null, valuationAsOf: null,
}

function make(over: Partial<Investment>, position: Partial<Position> = {}): Investment {
  return {
    id: 'i1', familyId: 'f1', name: 'Petrobras PN', ticker: 'PETR4', category: 'stock', institution: null,
    visibility: 'private', ownerId: 'u1', holderId: 'u1', valuationMode: 'unit_price', contractedRatePct: null,
    indexKind: null, maturityOn: null, notes: null, accessLevel: 3,
    position: { ...emptyPosition, ...position }, ...over,
  }
}

const renderCard = (i: Investment) =>
  render(<MemoryRouter><ul><InvestmentCard investment={i} /></ul></MemoryRouter>)

describe('InvestmentCard', () => {
  it('sem movimentos: não mostra valor inventado nem resultado', () => {
    renderCard(make({}))
    expect(screen.getByText('Sem movimentos ainda')).toBeInTheDocument()
    expect(screen.queryByText('sem preço')).not.toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/investimentos/i1')
  })

  it('com posição e sem avaliação: mostra o custo e avisa "sem preço", sem calcular lucro', () => {
    renderCard(make({}, { quantity: '10.00000000', costBasisCents: 30000, avgPriceCents: '3000.00000000', movementsCount: 1 }))
    expect(screen.getByText('R$ 300,00')).toBeInTheDocument()
    expect(screen.getByText('sem preço')).toBeInTheDocument()
    expect(screen.getByText(/10 un\. · preço médio/)).toBeInTheDocument()
  })

  it('com avaliação: mostra o valor de mercado e o resultado em relação ao custo', () => {
    renderCard(make({}, { quantity: '10.00000000', costBasisCents: 30000, avgPriceCents: '3000.00000000', movementsCount: 1, marketValueCents: 33500 }))
    expect(screen.getByText('R$ 335,00')).toBeInTheDocument()
    const result = screen.getByText(/^\+?R\$ 35,00$/)
    expect(result.className).toContain('text-ledger')
  })

  it('resultado negativo usa a cor de perda', () => {
    renderCard(make({}, { quantity: '10.00000000', costBasisCents: 30000, avgPriceCents: '3000.00000000', movementsCount: 1, marketValueCents: 27000 }))
    const result = screen.getByText(/^[−-]R\$ 30,00$/)
    expect(result.className).toContain('text-coral')
  })

  it('posição zerada depois de vender tudo aparece como encerrada', () => {
    renderCard(make({}, { quantity: '0.00000000', costBasisCents: 0, movementsCount: 2, realizedResultCents: 4000 }))
    expect(screen.getByText('Posição encerrada')).toBeInTheDocument()
    expect(screen.queryByText('sem preço')).not.toBeInTheDocument()
  })

  it('renda fixa mostra o valor aplicado, não quantidade', () => {
    renderCard(make({ name: 'CDB Banco X', ticker: null, category: 'cdb_rdb', valuationMode: 'total_value' }, { costBasisCents: 100000, movementsCount: 1 }))
    expect(screen.getByText('Aplicado R$ 1.000,00')).toBeInTheDocument()
    expect(screen.queryByText(/un\./)).not.toBeInTheDocument()
  })

  it('investimento compartilhado é identificado no cartão', () => {
    renderCard(make({ visibility: 'shared' }))
    expect(screen.getByText(/Compartilhado/)).toBeInTheDocument()
  })
})
