import { useMemo } from 'react'
import { SelectField } from '@/components/ui/Field'
import { chipClass, chipRowClass } from '@/components/ui/chips'
import { useMonthCardEntries } from '@/features/cards/hooks'
import { CategoryIcon } from '@/features/categories/CategoryIcon'
import { CategoryOptions } from '@/features/categories/CategoryOptions'
import { mostUsedCategories } from '@/features/categories/mostUsed'
import { addMonths, currentMonth } from '@/lib/dates'
import type { Category } from '@/types/domain'
import { useCategories, useMonthTransactions } from './hooks'

/**
 * Todas as categorias na lista e, abaixo, atalhos das mais usadas neste mês e no anterior. Os atalhos vêm dos
 * próprios lançamentos (nada é gravado no aparelho); se essa busca falhar, a lista completa continua valendo.
 */
export function CategoryPicker({ kind, value, onChange, error }: { kind: Category['kind']; value: string; onChange: (id: string) => void; error?: string | undefined }) {
  const month = currentMonth()
  const previous = addMonths(month, -1)
  const categories = useCategories()
  const txs = [useMonthTransactions(month), useMonthTransactions(previous)]
  const entries = [useMonthCardEntries(month), useMonthCardEntries(previous)]
  const [tx0, tx1] = [txs[0]!.data, txs[1]!.data]
  const [e0, e1] = [entries[0]!.data, entries[1]!.data]
  const loading = [...txs, ...entries].some((q) => q.isPending)

  // Só depois de tudo carregado: os atalhos não podem trocar de lugar embaixo do dedo.
  const usual = useMemo(
    () => (loading ? [] : mostUsedCategories(categories.data ?? [], kind, [...(tx0 ?? []), ...(tx1 ?? [])], [...(e0 ?? []), ...(e1 ?? [])])),
    [loading, categories.data, kind, tx0, tx1, e0, e1],
  )

  return (
    <div className="space-y-1">
      <SelectField inline label="Categoria" name="category_id" value={value} onChange={(e) => onChange(e.target.value)} error={error}>
        <CategoryOptions categories={categories.data ?? []} kind={kind} />
      </SelectField>
      {loading && <div className="h-13" aria-hidden />}
      {usual.length > 0 && (
        <div role="group" aria-label="Mais usadas" className={chipRowClass}>
          {usual.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === value} onClick={() => onChange(c.id === value ? '' : c.id)} className={chipClass(c.id === value)}>
              <CategoryIcon category={c} />
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
