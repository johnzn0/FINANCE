import { ArrowLeftRight, CircleDashed, ReceiptText, TrendingUp } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CategoryIcon } from '@/features/categories/CategoryIcon'
import type { Category, Transaction } from '@/types/domain'
import { isCardPayment, isInvestmentFlow, isTransfer } from './labels'

function fallbackIcon(kind: Transaction['kind'] | undefined): LucideIcon {
  if (!kind) return CircleDashed
  if (isTransfer({ kind })) return ArrowLeftRight
  if (isInvestmentFlow({ kind })) return TrendingUp
  if (isCardPayment({ kind })) return ReceiptText
  return CircleDashed
}

/** Ícone à esquerda de cada linha: o da categoria ou, sem ela, o do tipo. Decorativo: o texto diz o mesmo. */
export function RowIcon({ category, kind }: { category?: Category | undefined; kind?: Transaction['kind'] }) {
  const Fallback = fallbackIcon(kind)
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-field bg-tide" aria-hidden>
      {category ? <CategoryIcon category={category} className="size-[1.125rem]" /> : <Fallback className="size-[1.125rem] text-fog" />}
    </span>
  )
}
