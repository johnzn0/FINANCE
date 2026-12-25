import { ChevronRight, CreditCard } from 'lucide-react'
import { Link } from 'react-router'
import { dueInfo } from '@/features/cards/labels'
import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'
import type { Card } from '@/types/domain'

const linkClass = 'inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline'

/** A fatura mais antiga em aberto de cada cartão, da que vence antes para a que vence depois (dados do banco). */
export function BillsToPay({ cards }: { cards: Card[] | undefined }) {
  const bills = (cards ?? [])
    .flatMap((card) => (card.summary.nextDue ? [{ card, due: card.summary.nextDue }] : []))
    .sort((a, b) => a.due.dueOn.localeCompare(b.due.dueOn))
  const hasCards = (cards ?? []).some((c) => !c.archived)

  return (
    <section className="mt-5 md:mt-10" aria-labelledby="faturas">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h2 id="faturas" className="text-lg font-semibold">Faturas a pagar</h2>
        {hasCards && <Link to="/cartoes" className={linkClass}>Ver cartões</Link>}
      </div>
      {bills.length > 0 && (
        <ul className="divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
          {bills.map(({ card, due }) => {
            const info = dueInfo(due.dueOn)
            return (
              <li key={card.id}>
                <Link to={`/cartoes/${card.id}/faturas/${due.month}`} className="flex items-center gap-3 px-3.5 py-3 transition-colors hover:bg-tide/50">
                  <span className="grid size-9 shrink-0 place-items-center rounded-field bg-tide" aria-hidden>
                    <CreditCard className={cn('size-[1.125rem]', info.late ? 'text-coral' : 'text-fog')} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{card.name}</span>
                    <span className={cn('block text-sm', info.late ? 'text-coral' : 'text-fog')}>{info.text}</span>
                  </span>
                  <span className="shrink-0 font-display text-lg font-medium tabular-nums">{formatCents(due.dueCents)}</span>
                  <ChevronRight className="size-5 shrink-0 text-fog" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {!cards && <p className="text-sm text-fog">—</p>}
      {cards && bills.length === 0 && hasCards && <p className="text-sm text-fog">Nenhuma fatura a pagar.</p>}
      {cards && bills.length === 0 && !hasCards && (
        <p className="text-sm text-fog">
          Nenhum cartão cadastrado. <Link to="/cartoes" className={linkClass}>Adicionar em Cartões</Link>
        </p>
      )}
    </section>
  )
}
