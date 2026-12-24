import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '@/types/domain'
import { CategoriesPage } from './CategoriesPage'

const create = vi.fn()
const update = vi.fn()
const setArchived = vi.fn()
let role = 'admin'
const cat = (over: Partial<Category>): Category => ({
  id: 'x', name: 'X', kind: 'expense', icon: 'tag', color: 'slate', systemKey: null, createdBy: 'u1', archived: false, ...over,
})
const list = [
  cat({ id: 'd', name: 'Mercado', systemKey: 'expense.mercado', createdBy: null, icon: 'shopping-cart', color: 'amber' }),
  cat({ id: 'mine', name: 'Violão', icon: 'music', color: 'violet' }),
  cat({ id: 'other', name: 'Futebol', createdBy: 'u2' }),
  cat({ id: 'old', name: 'Aquário', archived: true }),
  cat({ id: 'yield', name: 'Rendimentos', kind: 'income', systemKey: 'income.rendimentos', createdBy: null }),
]
const mutation = (mutate: ReturnType<typeof vi.fn>) => ({ mutate, reset: vi.fn(), isPending: false, isError: false, error: null })

vi.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ open, title, children }: { open: boolean; title: string; children: ReactNode }) => (open ? <div role="dialog" aria-label={title}>{children}</div> : null),
}))
vi.mock('@/components/ui/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('@/features/families/hooks', () => ({ useFamily: () => ({ role }) }))
vi.mock('@/features/transactions/hooks', () => ({ useCategories: () => ({ data: list, isPending: false, isError: false }) }))
vi.mock('./hooks', () => ({
  useCreateCategory: () => mutation(create), useUpdateCategory: () => mutation(update), useSetCategoryArchived: () => mutation(setArchived),
}))

const show = () => render(<MemoryRouter><CategoriesPage /></MemoryRouter>)

describe('Conta → Categorias', () => {
  beforeEach(() => { role = 'admin'; create.mockClear(); update.mockClear(); setArchived.mockClear() })

  it('separa por tipo e esconde as arquivadas até pedir', () => {
    show()
    expect(screen.getByText('Mercado')).toBeInTheDocument()
    expect(screen.queryByText('Aquário')).not.toBeInTheDocument()
    expect(screen.queryByText('Rendimentos')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver arquivadas (1)' }))
    expect(screen.getByText('Aquário')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Receitas' }))
    expect(screen.getByText('Rendimentos')).toBeInTheDocument()
  })

  it('cria com nome, tipo, ícone e cor; nome vazio não envia', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Nova' }))
    const dialog = screen.getByRole('dialog', { name: 'Nova categoria' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Criar' }))
    expect(create).not.toHaveBeenCalled()
    expect(within(dialog).getByText('Dê um nome à categoria.')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Nome'), { target: { value: ' Cinema ' } })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'TV e streaming' }))
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Rosa' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Criar' }))
    expect(create.mock.calls[0]![0]).toMatchObject({ name: 'Cinema', kind: 'expense', icon: 'tv', color: 'pink' })
    expect(create.mock.calls[0]![0].requestId).toBeTruthy()
  })

  it('edita e arquiva com confirmação; restaura uma arquivada', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: /Violão/ }))
    const dialog = screen.getByRole('dialog', { name: 'Editar categoria' })
    expect(within(dialog).getByRole('radio', { name: 'Música' })).toBeChecked()
    fireEvent.change(within(dialog).getByLabelText('Nome'), { target: { value: 'Música' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(update.mock.calls[0]![0]).toEqual({ id: 'mine', name: 'Música', kind: 'expense', icon: 'music', color: 'violet' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Arquivar categoria' }))
    expect(setArchived).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Arquivar' }))
    expect(setArchived.mock.calls[0]![0]).toEqual({ id: 'mine', archived: true })
  })

  it('restaurar aparece só na arquivada', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Ver arquivadas (1)' }))
    fireEvent.click(screen.getByRole('button', { name: /Aquário/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar categoria' }))
    expect(setArchived.mock.calls[0]![0]).toEqual({ id: 'old', archived: false })
  })

  it('padrão tem tipo fixo e "Rendimentos" não oferece arquivar', () => {
    show()
    fireEvent.click(screen.getByRole('radio', { name: 'Receitas' }))
    fireEvent.click(screen.getByRole('button', { name: /Rendimentos/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByLabelText('Tipo')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Arquivar/ })).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(update.mock.calls[0]![0]).toMatchObject({ kind: 'income' })
  })

  it('integrante só abre as que criou', () => {
    role = 'member'
    show()
    expect(screen.queryByRole('button', { name: /Mercado/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Futebol/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Violão/ })).toBeInTheDocument()
  })
})
