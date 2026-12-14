import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Investment, Wallet } from '@/types/domain'
import { MovementSheet } from './MovementSheet'

const mutate = vi.fn()
const toast = vi.fn()
let wallets: Wallet[] = []

// O <dialog> nativo não faz parte do que se testa aqui; a lógica do formulário sim.
vi.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) =>
    open ? <div role="dialog" aria-label={title}>{children}</div> : null,
}))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => ({ data: wallets }) }))
vi.mock('./hooks', () => ({
  useRecordMovement: () => ({ mutate, reset: vi.fn(), isError: false, isPending: false, error: null }),
}))

const W1 = '11111111-1111-4111-8111-111111111111'
const W2 = '22222222-2222-4222-8222-222222222222'
const W_VOUCHER = '33333333-3333-4333-8333-333333333333'
const W_READONLY = '44444444-4444-4444-8444-444444444444'

const wallet = (id: string, name: string, over: Partial<Wallet> = {}): Wallet => ({
  id, familyId: 'f1', name, kind: 'bank_account', visibility: 'private', ownerId: 'u1', balanceCents: 100000, canWrite: true, ...over,
})

const stock: Investment = {
  id: 'i1', familyId: 'f1', name: 'Petrobras PN', ticker: 'PETR4', category: 'stock', institution: null, visibility: 'private',
  ownerId: 'u1', holderId: 'u1', valuationMode: 'unit_price', contractedRatePct: null, indexKind: null, maturityOn: null, notes: null,
  accessLevel: 3,
  position: {
    quantity: '10.00000000', costBasisCents: 30000, capitalInCents: 30000, capitalOutCents: 0, amortizationCents: 0, realizedResultCents: 0,
    incomeReceivedCents: 0, movementsCount: 1, avgPriceCents: '3000.00000000', marketValueCents: null, valuationAsOf: null,
  },
}

const open = () => render(<MovementSheet investment={stock} open onClose={vi.fn()} />)
const walletSelect = () => screen.getByLabelText(/carteira/i) as HTMLSelectElement
const typeInto = (label: string, digits: string) => {
  const input = screen.getByLabelText(label) as HTMLInputElement
  fireEvent.change(input, { target: { value: `${input.value}${digits}` } })
}

beforeEach(() => {
  mutate.mockReset()
  toast.mockReset()
  localStorage.clear()
  wallets = [
    wallet(W1, 'Conta principal'),
    wallet(W2, 'Reserva'),
    wallet(W_VOUCHER, 'Vale-alimentação', { kind: 'meal_voucher' }),
    wallet(W_READONLY, 'Só leitura', { canWrite: false }),
  ]
})

describe('MovementSheet: carteira', () => {
  it('não oferece vale-alimentação nem carteira sem permissão de escrita', () => {
    open()
    const names = Array.from(walletSelect().options).map((o) => o.textContent)
    expect(names.some((n) => n?.includes('Vale-alimentação'))).toBe(false)
    expect(names.some((n) => n?.includes('Só leitura'))).toBe(false)
    expect(names.some((n) => n?.includes('Conta principal'))).toBe(true)
    expect(names[0]).toBe('Não lançar em carteira')
  })

  it('compra começa na última carteira usada', () => {
    localStorage.setItem('ao-finance:last-invest-wallet', W2)
    open()
    expect(walletSelect().value).toBe(W2)
  })

  it('venda e proventos NÃO herdam a carteira lembrada (não creditar conta sem pedir)', () => {
    localStorage.setItem('ao-finance:last-invest-wallet', W2)
    open()
    fireEvent.change(screen.getByLabelText('Tipo de movimento'), { target: { value: 'sell' } })
    expect(walletSelect().value).toBe('')
    fireEvent.change(screen.getByLabelText('Tipo de movimento'), { target: { value: 'dividend' } })
    expect(walletSelect().value).toBe('')
  })

  it('a escolha explícita da pessoa se mantém ao trocar o tipo', () => {
    open()
    fireEvent.change(walletSelect(), { target: { value: W1 } })
    fireEvent.change(screen.getByLabelText('Tipo de movimento'), { target: { value: 'sell' } })
    expect(walletSelect().value).toBe(W1)
  })

  it('carteira lembrada que não está mais disponível é ignorada', () => {
    localStorage.setItem('ao-finance:last-invest-wallet', W_VOUCHER)
    open()
    expect(walletSelect().value).toBe('')
  })
})

describe('MovementSheet: envio', () => {
  it('compra: calcula o total por quantidade × preço e envia centavos exatos', () => {
    open()
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '10' } })
    typeInto('Preço por unidade', '2550')
    expect((screen.getByLabelText('Valor total') as HTMLInputElement).value).toBe('R$ 255,00')
    fireEvent.change(walletSelect(), { target: { value: W1 } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(mutate).toHaveBeenCalledTimes(1)
    const sent = mutate.mock.calls[0]![0]
    expect(sent).toMatchObject({ investmentId: 'i1', kind: 'buy', amountCents: 25500, quantity: '10.00000000', walletId: W1 })
    expect(typeof sent.requestId).toBe('string')
  })

  it('quantidade fracionada com vírgula chega como decimal exato', () => {
    open()
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '0,5' } })
    typeInto('Preço por unidade', '1001')
    // 0,5 × R$ 10,01 = R$ 5,005 → arredonda para o centavo
    expect((screen.getByLabelText('Valor total') as HTMLInputElement).value).toBe('R$ 5,01')
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ quantity: '0.50000000', amountCents: 501 })
  })

  it('venda sem carteira escolhida envia walletId nulo (nenhum saldo muda)', () => {
    localStorage.setItem('ao-finance:last-invest-wallet', W1)
    open()
    fireEvent.change(screen.getByLabelText('Tipo de movimento'), { target: { value: 'sell' } })
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '4' } })
    typeInto('Valor total', '14000')
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ kind: 'sell', amountCents: 14000, quantity: '4.00000000', walletId: null })
  })

  it('sem valor ou sem quantidade, nada é enviado e o erro aparece no campo', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(mutate).not.toHaveBeenCalled()
    expect(screen.getAllByRole('alert').length + document.querySelectorAll('[aria-invalid="true"]').length).toBeGreaterThan(0)
  })

  it('provento não envia quantidade nem taxas, só IR como registro', () => {
    open()
    fireEvent.change(screen.getByLabelText('Tipo de movimento'), { target: { value: 'dividend' } })
    expect(screen.queryByLabelText('Quantidade')).not.toBeInTheDocument()
    typeInto('Valor líquido recebido', '1234')
    typeInto('IR retido (opcional)', '100')
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(mutate.mock.calls[0]![0]).toMatchObject({ kind: 'dividend', amountCents: 1234, quantity: null, feesCents: 0, taxWithheldCents: 100, walletId: null })
  })
})
