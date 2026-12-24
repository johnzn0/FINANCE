import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Card } from '@/types/domain'
import { CardForm } from './CardForm'

const create = vi.fn()
const update = vi.fn()
let wallets: object[] = []
const mutation = (mutate: ReturnType<typeof vi.fn>) => ({ mutate, reset: vi.fn(), isPending: false, error: null })

vi.mock('@/components/ui/Sheet', () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div>{children}</div> : null) }))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('@/features/families/hooks', () => ({ useFamily: () => ({ role: 'admin', canCreateSharedWallets: true }) }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => ({ data: wallets }) }))
vi.mock('./hooks', () => ({ useCreateCard: () => mutation(create), useUpdateCard: () => mutation(update) }))

const conta = { id: '00000000-0000-4000-8000-000000000001', name: 'Conta', kind: 'bank_account', canWrite: true }
const outra = { id: '00000000-0000-4000-8000-000000000002', name: 'Outra', kind: 'bank_account', canWrite: true }
const vale = { id: '00000000-0000-4000-8000-000000000003', name: 'Vale', kind: 'meal_voucher', canWrite: true }
const hidden = '00000000-0000-4000-8000-000000000009'
const card = { id: 'c1', name: 'Casa', label: null, closingDay: 25, dueDay: 5, limitCents: null, visibility: 'shared', defaultWalletId: hidden, accessLevel: 3 } as Card
const show = (c?: Card) => render(<MemoryRouter><CardForm open onClose={vi.fn()} card={c} /></MemoryRouter>)
const select = () => screen.getByLabelText('Conta que paga a fatura')

describe('conta vinculada ao cartão', () => {
  beforeEach(() => { create.mockClear(); update.mockClear() })

  it('com uma única conta, já vem escolhida (o vale não aparece)', () => {
    wallets = [conta, vale]
    show()
    expect(select()).toHaveValue(conta.id)
    expect(screen.queryByRole('option', { name: 'Vale' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nubank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }))
    expect(create.mock.calls[0]![0]).toMatchObject({ defaultWalletId: conta.id })
  })

  it('com mais de uma, obriga a escolher', () => {
    wallets = [conta, outra]
    show()
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nubank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }))
    expect(create).not.toHaveBeenCalled()
    expect(screen.getByText('Escolha a conta que paga a fatura.')).toBeInTheDocument()
  })

  it('sem nenhuma conta que possa pagar, deixa cadastrar sem vínculo', () => {
    wallets = [vale]
    show()
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nubank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }))
    expect(create.mock.calls[0]![0]).toMatchObject({ defaultWalletId: null })
  })

  it('editar cartão ligado a uma conta que a pessoa não vê mantém o vínculo', () => {
    wallets = [conta]
    show(card)
    expect(select()).toHaveValue(hidden)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(update.mock.calls[0]![0]).toMatchObject({ defaultWalletId: hidden })
  })
})
