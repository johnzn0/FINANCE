import { useMemo, useState } from 'react'
import { Notice } from '@/components/ui/Notice'
import { useWallets } from '@/features/wallets/hooks'
import { cn } from '@/lib/cn'
import { formatDateBR } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { formatCents } from '@/lib/money'
import type { Investment, InvestmentMovement } from '@/types/domain'
import { EditMovementSheet } from './EditMovementSheet'
import { formatQuantity } from './format'
import { useInvestmentMovements } from './hooks'
import { isCapitalIn, isIncomeKind, movementLabel } from './labels'

/** Movimentos do investimento, do mais recente ao mais antigo. Tocar abre a edição. */
export function InvestmentHistory({ investment }: { investment: Investment }) {
  const movements = useInvestmentMovements(investment.id)
  const wallets = useWallets()
  const [selected, setSelected] = useState<InvestmentMovement | null>(null)
  const walletName = useMemo(() => new Map((wallets.data ?? []).map((w) => [w.id, w.name])), [wallets.data])

  return (
    <section aria-labelledby="mov-title" className="mt-10">
      <h2 id="mov-title" className="text-lg font-semibold">Movimentos</h2>
      {movements.isPending && <p className="mt-3 text-fog">Carregando…</p>}
      {movements.isError && <div className="mt-3"><Notice tone="error">{friendlyError(movements.error)}</Notice></div>}
      {movements.data?.length === 0 && <p className="mt-3 text-fog">Nenhum movimento ainda.</p>}
      {movements.data && movements.data.length > 0 && (
        <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
          {movements.data.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => setSelected(m)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-tide/50">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {movementLabel[m.kind]}
                    {m.quantity && <span className="font-normal text-fog"> · {formatQuantity(m.quantity)} un.</span>}
                  </p>
                  <p className="truncate text-sm text-fog">
                    {formatDateBR(m.occurredOn)}
                    {m.walletId && ` · ${walletName.get(m.walletId) ?? 'carteira'}`}
                  </p>
                </div>
                <span className={cn('font-display text-lg font-medium tabular-nums', isIncomeKind(m.kind) ? 'text-ledger' : 'text-foam')}>
                  {isCapitalIn(m.kind) ? '−' : '+'}
                  {formatCents(m.amountCents)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <EditMovementSheet investment={investment} movement={selected} onClose={() => setSelected(null)} />
    </section>
  )
}
