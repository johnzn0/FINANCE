import { describe, expect, it } from 'vitest'
import type { CardExpenseEntry, Category, Transaction } from '@/types/domain'
import { mostUsedCategories } from './mostUsed'

const cat = (id: string, over: Partial<Category> = {}): Category => ({ id, name: id, kind: 'expense', icon: 'tag', color: 'slate', systemKey: null, createdBy: null, archived: false, ...over })
const tx = (categoryId: string | null) => ({ categoryId }) as Transaction
const entry = (purchaseId: string, categoryId: string) => ({ purchaseId, categoryId }) as CardExpenseEntry
const ids = (list: Category[]) => list.map((c) => c.id)

describe('mostUsedCategories', () => {
  const cats = [cat('casa'), cat('mercado'), cat('lazer'), cat('velha', { archived: true }), cat('salario', { kind: 'income' })]

  it('da mais para a menos usada, só do tipo pedido, sem arquivadas nem "sem categoria"', () => {
    const txs = [tx('lazer'), tx('mercado'), tx('mercado'), tx('velha'), tx('velha'), tx('velha'), tx('salario'), tx(null)]
    expect(ids(mostUsedCategories(cats, 'expense', txs, []))).toEqual(['mercado', 'lazer'])
    expect(ids(mostUsedCategories(cats, 'income', txs, []))).toEqual(['salario'])
  })

  it('compra parcelada conta uma vez, não uma por parcela', () => {
    const entries = [entry('p1', 'casa'), entry('p1', 'casa'), entry('p1', 'casa')]
    expect(ids(mostUsedCategories(cats, 'expense', [tx('mercado'), tx('mercado')], entries))).toEqual(['mercado', 'casa'])
  })

  it('respeita o limite e não inventa atalho para quem ainda não usou nenhuma', () => {
    expect(mostUsedCategories(cats, 'expense', [tx('casa'), tx('mercado'), tx('lazer')], [], 2)).toHaveLength(2)
    expect(mostUsedCategories(cats, 'expense', [], [])).toEqual([])
  })
})
