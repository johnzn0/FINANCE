import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'
import type { Category, Transaction } from '@/types/domain'
import { todayISO } from '@/lib/dates'
import { isInflow, isNeutral, kindText } from './labels'
import { RowIcon } from './RowIcon'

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
        'shrink-0 font-display text-lg font-medium tabular-nums',
        isNeutral(t) ? 'text-sky' : inflow ? 'text-ledger' : 'text-coral',
      )}
    >
      {inflow ? '+' : '−'}
      {formatCents(t.amountCents)}
    </span>
  )
  const body = (
    <>
      <RowIcon category={category} kind={t.kind} />
      <div className="min-w-0 flex-1 text-left">
        <p className="line-clamp-2 break-words font-medium">{t.description}</p>
        <p className="break-words text-sm text-fog">
          {category ? category.name : isNeutral(t) ? kindText[t.kind] : 'Sem categoria'} · {walletName}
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
          className="flex w-full items-center gap-3 px-3.5 py-3 transition-colors hover:bg-tide/50"
        >
          {body}
        </button>
      ) : (
        <div className="flex items-center gap-3 px-3.5 py-3">{body}</div>
      )}
    </li>
  )
}
