import { CategoryLabel } from '@/features/categories/CategoryIcon'
import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'
import type { Category, Transaction } from '@/types/domain'
import { todayISO } from '@/lib/dates'
import { isInflow, isNeutral, kindText } from './labels'

interface Props {
  transaction: Transaction
  walletName: string
  category?: Category | undefined
  onSelect?: (t: Transaction) => void
}

export function TransactionRow({ transaction: t, walletName, category, onSelect }: Props) {
  const inflow = isInflow(t)
  const note = t.note?.trim()
  const amount = (
    <span
      className={cn(
        'font-display text-lg font-medium tabular-nums',
        isNeutral(t) ? 'text-sky' : inflow ? 'text-ledger' : 'text-coral',
      )}
    >
      {inflow ? '+' : '−'}
      {formatCents(t.amountCents)}
    </span>
  )
  const body = (
    <>
      <div className="min-w-0 flex-1 text-left">
        <p className="line-clamp-2 break-words font-medium">{t.description}</p>
        <p className="truncate text-sm text-fog">
          {category ? <CategoryLabel category={category} /> : isNeutral(t) ? kindText[t.kind] : 'Sem categoria'} · {walletName}
          {t.occurredOn > todayISO() && ' · agendado'}
        </p>
        {note && <p className="line-clamp-2 break-words text-sm text-fog">{note}</p>}
      </div>
      {amount}
    </>
  )
  return (
    <li>
      {onSelect ? (
        <button
          type="button"
          onClick={() => onSelect(t)}
          className="flex w-full items-center gap-4 px-4 py-3.5 transition-colors hover:bg-tide/50"
        >
          {body}
        </button>
      ) : (
        <div className="flex items-center gap-4 px-4 py-3.5">{body}</div>
      )}
    </li>
  )
}
