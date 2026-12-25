import { monthLabel, monthName } from '@/lib/dates'
import type { CardExpenseEntry } from '@/types/domain'

/**
 * Compras feitas no mês que só viram despesa em faturas seguintes. Sem este aviso, quem acabou de comprar
 * procura a compra no mês atual e acha que ela sumiu.
 */
export function UpcomingNotice({ entries, onOpenMonth }: { entries: CardExpenseEntry[]; onOpenMonth: (month: string) => void }) {
  if (entries.length === 0) return null
  const first = entries.reduce((m, e) => (e.month < m ? e.month : m), entries[0]!.month)
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm text-fog">
      <p>{entries.length === 1 ? '1 compra entra em uma próxima fatura' : `${entries.length} compras entram nas próximas faturas`}</p>
      <button type="button" onClick={() => onOpenMonth(first)} aria-label={`Ver ${monthLabel(first)}`} className="min-h-11 font-medium text-accent hover:underline">
        Ver {monthName(first)}
      </button>
    </div>
  )
}
