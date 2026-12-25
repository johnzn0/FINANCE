import type { CardExpenseEntry, Category, Transaction } from '@/types/domain'

/** Categorias ativas do tipo, da mais para a menos usada. Compra parcelada conta uma vez, não por parcela. */
export function mostUsedCategories(
  categories: Category[],
  kind: Category['kind'],
  txs: Pick<Transaction, 'categoryId'>[],
  entries: Pick<CardExpenseEntry, 'categoryId' | 'purchaseId'>[],
  limit = 5,
): Category[] {
  const uses = new Map<string, number>()
  const add = (id: string | null) => { if (id) uses.set(id, (uses.get(id) ?? 0) + 1) }
  for (const t of txs) add(t.categoryId)
  for (const e of new Map(entries.map((x) => [x.purchaseId, x])).values()) add(e.categoryId)
  return categories
    .filter((c) => c.kind === kind && !c.archived && uses.has(c.id))
    .sort((a, b) => uses.get(b.id)! - uses.get(a.id)!)
    .slice(0, limit)
}
