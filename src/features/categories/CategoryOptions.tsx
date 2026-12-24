import type { Category } from '@/types/domain'
import { selectableCategories } from './labels'

/** Opções de categoria dos formulários de lançamento e de compra no cartão. */
export function CategoryOptions({ categories, kind, currentId }: { categories: Category[]; kind: Category['kind']; currentId?: string | null | undefined }) {
  return (
    <>
      <option value="">Sem categoria</option>
      {selectableCategories(categories, kind, currentId).map((c) => (
        <option key={c.id} value={c.id}>{c.name}{c.archived ? ' (arquivada)' : ''}</option>
      ))}
    </>
  )
}
