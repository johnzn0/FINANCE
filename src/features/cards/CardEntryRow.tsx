import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'
import type { CardExpenseEntry } from '@/types/domain'
import { installmentText } from './labels'

interface Props {
  entry: CardExpenseEntry
  cardName: string
  categoryName?: string | undefined
}

/** Parcela de cartão no Histórico: despesa no mês da fatura; abre a fatura correspondente. */
export function CardEntryRow({ entry: e, cardName, categoryName }: Props) {
  const refund = e.kind === 'refund'
  return (
    <li>
      <Link to={`/cartoes/${e.cardId}/faturas/${e.month}`} className="flex w-full items-center gap-4 px-4 py-3.5 transition-colors hover:bg-tide/50">
        <div className="min-w-0 flex-1 text-left">
          <p className="line-clamp-2 break-words font-medium">{e.description}</p>
          <p className="truncate text-sm text-fog">
            {categoryName ?? 'Sem categoria'} · Cartão · {installmentText(e)} · {cardName}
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
