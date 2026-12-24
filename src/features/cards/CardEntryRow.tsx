import { Link } from 'react-router'
import { CategoryLabel } from '@/features/categories/CategoryIcon'
import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'
import type { CardExpenseEntry, Category } from '@/types/domain'
import { installmentText } from './labels'

interface Props {
  entry: CardExpenseEntry
  cardName: string
  category?: Category | undefined
}

/** Parcela de cartão no Histórico e no painel: despesa no mês da fatura; abre a fatura correspondente. */
export function CardEntryRow({ entry: e, cardName, category }: Props) {
  const refund = e.kind === 'refund'
  return (
    <li>
      <Link to={`/cartoes/${e.cardId}/faturas/${e.month}`} className="flex w-full items-center gap-4 px-4 py-3.5 transition-colors hover:bg-tide/50">
        <div className="min-w-0 flex-1 text-left">
          <p className="line-clamp-2 break-words font-medium">{e.description}</p>
          <p className="mt-0.5 flex items-center gap-2 text-sm text-fog">
            <span className="shrink-0 rounded-md border border-reef bg-tide px-1.5 text-xs font-medium leading-5 text-foam">Cartão</span>
            <span className="min-w-0 truncate">{cardName} · {installmentText(e)} · {category ? <CategoryLabel category={category} /> : 'Sem categoria'}</span>
          </p>
        </div>
        <span className={cn('font-display text-lg font-medium tabular-nums', refund ? 'text-ledger' : 'text-coral')}>
          {refund ? '+' : '−'}
          {formatCents(e.amountCents)}
        </span>
      </Link>
    </li>
  )
}
