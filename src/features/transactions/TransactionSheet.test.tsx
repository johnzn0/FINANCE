import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TransactionMode } from './sheetContext'
import { TransactionSheet } from './TransactionSheet'

const createTx = vi.fn()
const createTransfer = vi.fn()
const createPurchase = vi.fn()
const toast = vi.fn()
const onClose = vi.fn()
const mutation = (mutate: unknown) => ({ mutate, reset: vi.fn(), isError: false, isPending: false, error: null })
type Q = { data: unknown; isPending: boolean; isError: boolean; error: Error | null; isFetching: boolean; refetch: () => void }
const ok = (data: unknown): Q => ({ data, isPending: false, isError: false, error: null, isFetching: false, refetch: vi.fn() })
const failed = (): Q => ({ ...ok(undefined), isError: true, error: new Error('Failed to fetch') })
let wallets: Q
let cards: Q

vi.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) => (open ? <div role="dialog" aria-label={title}>{children}</div> : null),
  SheetFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => toast }))
vi.mock('@/features/wallets/hooks', () => ({ useWallets: () => wallets }))
vi.mock('./hooks', () => ({
  useCreateTransaction: () => mutation(createTx),
  useCreateTransfer: () => mutation(createTransfer),
  useCategories: () => ok([
    { id: K_CASA, name: 'Casa', kind: 'expense', icon: 'house', color: 'indigo', systemKey: null, createdBy: null, archived: false },
    { id: K_MERCADO, name: 'Mercado', kind: 'expense', icon: 'shopping-cart', color: 'amber', systemKey: null, createdBy: null, archived: false },
    { id: K_LAZER, name: 'Lazer', kind: 'expense', icon: 'tag', color: 'pink', systemKey: null, createdBy: null, archived: false },
    { id: K_SALARIO, name: 'Salário', kind: 'income', icon: 'briefcase', color: 'blue', systemKey: null, createdBy: null, archived: false },
  ]),
  useMonthTransactions: (month: string) => ok(month === '2026-12' ? [{ categoryId: K_MERCADO }, { categoryId: K_MERCADO }, { categoryId: K_CASA }] : []),
}))
vi.mock('@/features/cards/hooks', () => ({
  useCards: () => cards,
  useMonthCardEntries: () => ok([]),
  useCreatePurchase: () => mutation(createPurchase),
  useDebounced: <T,>(v: T) => v,
  usePurchasePreview: (input: { installmentsCount: number; totalCents: number } | null) => ({
    isError: false,
    error: null,
    data: input ? Array.from({ length: input.installmentsCount }, (_, i) => ({ number: i + 1, amountCents: input.totalCents / input.installmentsCount, month: `2027-0${i + 1}`, dueOn: `2027-0${i + 1}-05`, closingOn: '2026-12-25' })) : undefined,
  }),
}))

const id = (n: string) => `00000000-0000-4000-8000-0000000000${n}`
const [CONTA, VALE, POUPANCA, NUBANK, K_CASA, K_MERCADO, K_LAZER, K_SALARIO] = [id('a1'), id('a2'), id('a3'), id('d1'), id('c1'), id('c2'), id('c3'), id('c4')]
const card = (over: object) => ({ id: NUBANK, name: 'Nubank', archived: false, accessLevel: 3, defaultWalletId: CONTA, ...over })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 12))
  localStorage.clear()
  for (const f of [createTx, createTransfer, createPurchase, toast, onClose]) f.mockReset()
  wallets = ok([
    { id: VALE, name: 'Vale', kind: 'meal_voucher', balanceCents: 1000, canWrite: true },
    { id: CONTA, name: 'Conta', kind: 'bank_account', balanceCents: 5000, canWrite: true },
    { id: POUPANCA, name: 'Poupança', kind: 'bank_account', balanceCents: 5000, canWrite: true },
    { id: id('a9'), name: 'Só leitura', kind: 'bank_account', balanceCents: 5000, canWrite: false },
  ])
  cards = ok([card({})])
})
afterEach(() => vi.useRealTimers())

const show = (mode: TransactionMode = 'expense') => render(<MemoryRouter><TransactionSheet open mode={mode} onClose={onClose} /></MemoryRouter>)
const fill = (value = '45,90', description = 'Padaria') => {
  fireEvent.change(screen.getByLabelText('Valor'), { target: { value } })
  fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: description } })
}
const submit = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const payWith = () => within(screen.getByRole('group', { name: 'Pago com' }))
const usual = () => within(screen.getByRole('group', { name: 'Mais usadas' }))

describe('Novo lançamento em conta', () => {
  it('manda a despesa para a conta escolhida, com a categoria e a data de hoje', () => {
    show()
    fill()
    fireEvent.click(payWith().getByRole('radio', { name: /Poupança/ }))
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: K_LAZER } })
    submit('Registrar despesa')
    expect(createTx).toHaveBeenCalledTimes(1)
    expect(createTx.mock.calls[0]![0]).toMatchObject({ walletId: POUPANCA, kind: 'expense', amountCents: 4590, description: 'Padaria', occurredOn: '2026-12-14', categoryId: K_LAZER, note: null })
    expect(createTx.mock.calls[0]![0].requestId).toBeTruthy()
    expect(createPurchase).not.toHaveBeenCalled()
  })

  it('começa na conta bancária e, depois, na última usada; carteira sem permissão não aparece', () => {
    const { unmount } = show()
    expect(payWith().getByRole('radio', { name: /^Conta/ })).toBeChecked()
    expect(payWith().queryByRole('radio', { name: /Só leitura/ })).not.toBeInTheDocument()
    unmount()
    localStorage.setItem('ao-finance:last-wallet', VALE)
    show()
    expect(payWith().getByRole('radio', { name: /^Vale/ })).toBeChecked()
  })

  it('sem valor nem descrição mostra o que falta e não envia', () => {
    show()
    submit('Registrar despesa')
    expect(screen.getByText('Informe um valor maior que zero.')).toBeInTheDocument()
    expect(screen.getByText('Descreva o lançamento.')).toBeInTheDocument()
    expect(createTx).not.toHaveBeenCalled()
  })

  it('data e nota abrem pelos botões e vão no envio', () => {
    show()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Data: Hoje' }))
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-12-13' } })
    expect(screen.getByRole('button', { name: 'Data: Ontem' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Nota' }))
    fireEvent.change(screen.getByLabelText('Observação (opcional)'), { target: { value: 'com a Bia' } })
    submit('Registrar despesa')
    expect(createTx.mock.calls[0]![0]).toMatchObject({ occurredOn: '2026-12-13', note: 'com a Bia' })
  })

  it('erro na data abre o campo, mesmo se ele estiver recolhido', () => {
    show()
    fill()
    const date = screen.getByRole('button', { name: 'Data: Hoje' })
    fireEvent.click(date)
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /^Data/ }))
    submit('Registrar despesa')
    expect(screen.getByText('Informe a data.')).toBeVisible()
    expect(screen.getByRole('button', { name: /^Data/ })).toHaveAttribute('aria-expanded', 'true')
    expect(createTx).not.toHaveBeenCalled()
  })

  it('transferência continua igual e sem o vale', () => {
    show()
    fireEvent.click(screen.getByRole('radio', { name: 'Transferência' }))
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '10,00' } })
    expect(within(screen.getByLabelText('De')).queryByRole('option', { name: /Vale/ })).not.toBeInTheDocument()
    submit('Registrar transferência')
    expect(createTransfer.mock.calls[0]![0]).toMatchObject({ fromWalletId: CONTA, toWalletId: POUPANCA, amountCents: 1000, occurredOn: '2026-12-14' })
  })

  it.each([['vale', () => VALE], ['cartão', () => NUBANK]])('última origem foi o %s: a transferência ainda começa entre duas contas diferentes', (_, last) => {
    localStorage.setItem('ao-finance:last-wallet', last())
    show('transfer')
    expect(screen.getByLabelText('De')).toHaveValue(CONTA)
    expect(screen.getByLabelText('Para')).toHaveValue(POUPANCA)
  })
})

describe('Atalhos de categoria', () => {
  it('mostra as mais usadas; tocar escolhe, tocar de novo tira', () => {
    show()
    expect(usual().getAllByRole('button').map((b) => b.textContent)).toEqual(['Mercado', 'Casa'])
    const chip = usual().getByRole('button', { name: 'Mercado' })
    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Categoria')).toHaveValue(K_MERCADO)
    fireEvent.click(chip)
    expect(screen.getByLabelText('Categoria')).toHaveValue('')
  })

  it('trocar para receita limpa a categoria de despesa', () => {
    show()
    fireEvent.click(usual().getByRole('button', { name: 'Mercado' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Receita' }))
    expect(screen.getByLabelText('Categoria')).toHaveValue('')
    expect(screen.queryByRole('group', { name: 'Mais usadas' })).not.toBeInTheDocument()
  })
})

describe('Compra no cartão pelo "+"', () => {
  const pickCard = () => fireEvent.click(payWith().getByRole('radio', { name: /Nubank/ }))

  it('escolher o cartão pede as parcelas e grava a compra no cartão, sem lançamento de conta', () => {
    show()
    expect(screen.queryByLabelText('Parcelas')).not.toBeInTheDocument()
    fill('300,00', 'Tênis')
    pickCard()
    fireEvent.change(screen.getByLabelText('Parcelas'), { target: { value: '3' } })
    fireEvent.click(usual().getByRole('button', { name: 'Casa' }))
    submit('Registrar compra')
    expect(createPurchase).toHaveBeenCalledTimes(1)
    expect(createPurchase.mock.calls[0]![0]).toMatchObject({
      cardId: NUBANK, kind: 'purchase', description: 'Tênis', totalCents: 30000, installmentsCount: 3, purchasedOn: '2026-12-14', categoryId: K_CASA, firstInvoiceMonth: null, note: null,
    })
    expect(createPurchase.mock.calls[0]![0].requestId).toBeTruthy()
    expect(createTx).not.toHaveBeenCalled()
    createPurchase.mock.calls[0]![1].onSuccess()
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Compra de R\$\s300,00 em 3× registrada\./))
    expect(onClose).toHaveBeenCalled()
  })

  it('diz em qual fatura entra antes de gravar', () => {
    show()
    fill('300,00', 'Tênis')
    pickCard()
    expect(screen.getByText(/Entra na fatura de janeiro de 2027, que vence em 05\/01\/2027/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Parcelas'), { target: { value: '3' } })
    expect(screen.getByText(/3 parcelas, de janeiro de 2027 a março de 2027/)).toBeInTheDocument()
  })

  it('receita não vai para o cartão: volta para uma conta', () => {
    show()
    pickCard()
    fireEvent.click(screen.getByRole('radio', { name: 'Receita' }))
    const received = within(screen.getByRole('group', { name: 'Recebido em' }))
    expect(received.queryByRole('radio', { name: /Nubank/ })).not.toBeInTheDocument()
    expect(received.getByRole('radio', { name: /^Conta/ })).toBeChecked()
  })

  it('cartão arquivado ou só de leitura não aparece', () => {
    cards = ok([card({ archived: true }), card({ id: id('d2'), name: 'Da Bia', accessLevel: 1 })])
    show()
    expect(payWith().queryByRole('radio', { name: /Nubank|Da Bia/ })).not.toBeInTheDocument()
  })

  it('o cartão vem logo depois da conta sugerida, à vista sem rolar; o vale fica por último', () => {
    show()
    expect(payWith().getAllByRole('radio').map((r) => r.closest('label')!.textContent!.split(',')[0])).toEqual(['Conta', 'Nubank', 'Poupança', 'Vale'])
  })

  it('data da compra não pode ser futura', () => {
    show()
    pickCard()
    fireEvent.click(screen.getByRole('button', { name: 'Data: Hoje' }))
    expect(screen.getByLabelText('Data')).toHaveAttribute('max', '2026-12-14')
  })
})

describe('Falhas ao carregar', () => {
  it('sem conexão não diz que a pessoa não tem carteira: oferece tentar de novo', () => {
    wallets = failed()
    show()
    expect(screen.queryByText(/não tem nenhuma carteira/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(wallets.refetch).toHaveBeenCalled()
  })

  it('só os cartões falharam: avisa e ainda deixa lançar em conta', () => {
    cards = failed()
    show()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fill()
    submit('Registrar despesa')
    expect(createTx).toHaveBeenCalled()
  })
})
