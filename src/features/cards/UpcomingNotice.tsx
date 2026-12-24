import { CalendarClock } from 'lucide-react'
import { monthLabel } from '@/lib/dates'
import type { CardExpenseEntry } from '@/types/domain'

/**
 * Compras feitas no mês que só viram despesa em faturas seguintes. Sem este aviso, quem acabou de comprar
 * procura a compra no mês atual e acha que ela sumiu.
 */
export function UpcomingNotice({ entries, onOpenMonth }: { entries: CardExpenseEntry[]; onOpenMonth?: (month: string) => void }) {
  if (entries.length === 0) return null
  const first = entries.reduce((m, e) => (e.month < m ? e.month : m), entries[0]!.month)
  return (
    <div className="flex items-start gap-3 rounded-row border border-reef bg-harbor px-4 py-3 text-sm text-fog">
      <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <p>
          {entries.length === 1
            ? '1 compra no cartão feita neste mês entra em uma próxima fatura.'
            : `${entries.length} compras no cartão feitas neste mês entram nas próximas faturas.`}
        </p>
        {onOpenMonth && (
          <button type="button" onClick={() => onOpenMonth(first)} className="mt-1 min-h-6 font-medium text-accent hover:underline">
            Ver {monthLabel(first)}
          </button>
        )}
      </div>
    </div>
  )
}
