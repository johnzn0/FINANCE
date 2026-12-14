import { cn } from '@/lib/cn'
import { balanceTone, formatCents } from '@/lib/money'
import type { Wallet } from '@/types/domain'
import { kindColor, kindLabel, visibilityLabel } from './labels'

export function WalletRow({ wallet }: { wallet: Wallet }) {
  return (
    <li className="flex items-center gap-4 px-4 py-3.5">
      <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: kindColor[wallet.kind] }} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{wallet.name}</p>
        <p className="text-sm text-fog">
          {kindLabel[wallet.kind]} · {visibilityLabel(wallet)}
        </p>
      </div>
      <p className={cn('font-display text-lg font-medium tabular-nums', balanceTone(wallet.balanceCents))}>{formatCents(wallet.balanceCents)}</p>
    </li>
  )
}
