import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'
import type { Investment } from '@/types/domain'
import { formatQuantity, formatSigned, formatUnitPrice } from './format'
import { categoryLabel } from './labels'

/** Linha de um investimento: valor de mercado (ou custo, se ainda não há preço) e resultado. */
export function InvestmentCard({ investment: i }: { investment: Investment }) {
  const p = i.position
  const hasMarket = p.marketValueCents !== null
  const unrealized = hasMarket ? p.marketValueCents! - p.costBasisCents : null
  const byQuantity = i.valuationMode === 'unit_price'
  const closed = p.movementsCount > 0 && p.costBasisCents === 0 && (!byQuantity || p.quantity.replace(/[0.]/g, '') === '')

  return (
    <li>
      <Link to={`/investimentos/${i.id}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-tide/50">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{i.name}</p>
          <p className="truncate text-sm text-fog">
            {[i.ticker, categoryLabel[i.category], i.visibility === 'shared' ? 'Compartilhado' : null].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-0.5 truncate text-sm text-fog">
            {p.movementsCount === 0
              ? 'Sem movimentos ainda'
              : closed
                ? 'Posição encerrada'
                : byQuantity
                  ? `${formatQuantity(p.quantity)} un. · preço médio ${formatUnitPrice(p.avgPriceCents)}`
                  : `Aplicado ${formatCents(p.costBasisCents)}`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-lg font-medium tabular-nums">{formatCents(hasMarket ? p.marketValueCents! : p.costBasisCents)}</p>
          <p className={cn('text-sm tabular-nums', unrealized === null ? 'text-fog' : unrealized >= 0 ? 'text-ledger' : 'text-coral')}>
            {unrealized === null ? (p.movementsCount > 0 && !closed ? 'sem preço' : '\u00a0') : formatSigned(unrealized)}
          </p>
        </div>
      </Link>
    </li>
  )
}
