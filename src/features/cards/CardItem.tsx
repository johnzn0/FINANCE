import { ChevronRight, CreditCard } from 'lucide-react'
import { Link } from 'react-router'
import { formatDateBR } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import type { Card } from '@/types/domain'
import { StatusBadge } from './StatusBadge'
import { openMonthText } from './labels'

/** Linha de cartão na lista: fatura aberta, próximo vencimento e limite disponível (tudo vindo do banco). */
export function CardItem({ card: c }: { card: Card }) {
  const s = c.summary
  return (
    <li>
      <Link to={`/cartoes/${c.id}`} className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-tide/50">
        <CreditCard className="size-6 shrink-0 text-fog" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">
            {c.name}
            {c.label && <span className="font-normal text-fog"> · {c.label}</span>}
          </p>
          <p className="text-sm text-fog">
            Fatura de {openMonthText(s.openMonth)}: <span className="tabular-nums text-foam">{formatCents(s.openTotalCents)}</span>
          </p>
          {s.nextDue ? (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-fog">
              <span>Próximo vencimento {formatDateBR(s.nextDue.dueOn)} · <span className="tabular-nums text-foam">{formatCents(s.nextDue.dueCents)}</span></span>
              <StatusBadge status={s.nextDue.status} />
            </p>
          ) : (
            <p className="mt-1 text-sm text-fog">Nada a pagar.</p>
          )}
          {s.availableCents !== null && (
            <p className={s.availableCents < 0 ? 'text-sm text-coral' : 'text-sm text-fog'}>
              Limite disponível: <span className="tabular-nums">{formatCents(s.availableCents)}</span>
            </p>
          )}
        </div>
        <ChevronRight className="size-5 shrink-0 text-fog" aria-hidden />
      </Link>
    </li>
  )
}
