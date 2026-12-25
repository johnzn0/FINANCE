import { cn } from '@/lib/cn'
import type { InvoiceStatus } from '@/types/domain'
import { statusLabel, statusTone } from './labels'

/** Status da fatura em texto (nunca só cor). "Parcialmente paga" vencida ganha "· vencida"; aberta de um mês adiante, "Futura". */
export function StatusBadge({ status, overdue = false, future = false }: { status: InvoiceStatus; overdue?: boolean; future?: boolean }) {
  const tone = statusTone(status, overdue)
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
        tone === 'bad' && 'border-coral/50 text-coral',
        tone === 'good' && 'border-ledger/50 text-ledger',
        tone === 'neutral' && 'border-reef text-fog',
      )}
    >
      {future && status === 'open' ? 'Futura' : statusLabel[status]}
      {overdue && status !== 'overdue' ? ' · vencida' : ''}
    </span>
  )
}
