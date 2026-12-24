import { ArrowLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { useAuth } from '@/features/auth/AuthContext'
import { useFamily } from '@/features/families/hooks'
import { useCategories } from '@/features/transactions/hooks'
import { cn } from '@/lib/cn'
import { friendlyError } from '@/lib/errors'
import type { Category } from '@/types/domain'
import { CategoryIcon } from './CategoryIcon'
import { CategorySheet } from './CategorySheet'
import { canEditCategory } from './labels'

const kinds: Array<{ id: Category['kind']; label: string }> = [{ id: 'expense', label: 'Despesas' }, { id: 'income', label: 'Receitas' }]
const listClass = 'mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor'

export function CategoriesPage() {
  const { user } = useAuth()
  const family = useFamily()
  const categories = useCategories()
  const [kind, setKind] = useState<Category['kind']>('expense')
  const [showArchived, setShowArchived] = useState(false)
  const [sheet, setSheet] = useState<{ category?: Category } | null>(null)

  const isAdmin = family.role === 'admin'
  const mine = (categories.data ?? []).filter((c) => c.kind === kind)
  const active = mine.filter((c) => !c.archived)
  const archived = mine.filter((c) => c.archived)

  const row = (c: Category) => {
    const origin = c.systemKey ? 'Padrão' : c.createdBy === user?.id ? 'Criada por você' : 'Criada por outra pessoa do núcleo'
    const body = (
      <>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-tide"><CategoryIcon category={c} className="size-5" /></span>
        <span className="min-w-0 flex-1 text-left">
          <span className="block break-words font-medium">{c.name}</span>
          <span className="block text-sm text-fog">{origin}</span>
        </span>
      </>
    )
    return (
      <li key={c.id}>
        {canEditCategory(c, user?.id, isAdmin) ? (
          <button type="button" onClick={() => setSheet({ category: c })} className="flex w-full items-center gap-3 px-4 py-3 transition-colors hover:bg-tide/50">
            {body}
            <ChevronRight className="size-5 shrink-0 text-fog" aria-hidden />
          </button>
        ) : (
          <div className="flex items-center gap-3 px-4 py-3">{body}</div>
        )}
      </li>
    )
  }

  return (
    <div className="max-w-lg">
      <Link to="/conta" className="inline-flex items-center gap-1.5 text-sm text-fog hover:text-foam">
        <ArrowLeft className="size-4" aria-hidden />
        Conta
      </Link>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Categorias</h1>
          <p className="mt-1 text-fog">Valem para lançamentos, compras no cartão e filtros do histórico, para todo o núcleo.</p>
        </div>
        <Button onClick={() => setSheet({})} className="shrink-0">
          <Plus className="size-4" aria-hidden />
          Nova
        </Button>
      </div>

      <div role="radiogroup" aria-label="Tipo de categoria" className="mt-6 grid grid-cols-2 gap-1 rounded-field border border-reef bg-harbor p-1">
        {kinds.map((k) => (
          <label
            key={k.id}
            className={cn(
              'flex min-h-10 cursor-pointer items-center justify-center rounded-[0.6rem] text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
              kind === k.id ? 'bg-tide text-foam' : 'text-fog hover:text-foam',
            )}
          >
            <input type="radio" name="category-kind" value={k.id} checked={kind === k.id} onChange={() => { setKind(k.id); setShowArchived(false) }} className="sr-only" />
            {k.label}
          </label>
        ))}
      </div>

      {categories.isPending && <p className="mt-8 text-fog">Carregando…</p>}
      {categories.isError && <div className="mt-8"><Notice tone="error">{friendlyError(categories.error)}</Notice></div>}
      {active.length > 0 && <ul className={listClass}>{active.map(row)}</ul>}
      {!isAdmin && categories.data && <p className="mt-3 text-sm text-fog">Você pode editar as categorias que criou. As demais, só o administrador do núcleo.</p>}

      {archived.length > 0 && (
        <div className="mt-6">
          <Button variant="ghost" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Ocultar arquivadas' : `Ver arquivadas (${archived.length})`}
          </Button>
          {showArchived && <ul className={listClass}>{archived.map(row)}</ul>}
        </div>
      )}

      <CategorySheet open={sheet !== null} category={sheet?.category} defaultKind={kind} onClose={() => setSheet(null)} />
    </div>
  )
}
