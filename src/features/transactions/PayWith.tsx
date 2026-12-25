import { Banknote, CreditCard, Landmark, Utensils, Wallet as WalletIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { kindLabel } from '@/features/wallets/labels'
import { chipClass, chipRowClass } from '@/components/ui/chips'
import { cn } from '@/lib/cn'
import type { Card, Wallet, WalletKind } from '@/types/domain'

const kindIcon: Record<WalletKind, LucideIcon> = { bank_account: Landmark, meal_voucher: Utensils, cash: Banknote, other: WalletIcon }

export interface PaySource {
  id: string
  name: string
  type: 'wallet' | 'card'
  /** Lido por leitores de tela; na tela é o ícone que diz. */
  what: string
  Icon: LucideIcon
}

/** Origens possíveis: a sugerida primeiro, depois cartões, demais contas e dinheiro e, por fim, o vale. */
export function paySources(wallets: Wallet[], cards: Card[], firstId: string | null | undefined): PaySource[] {
  const ofWallet = (w: Wallet): PaySource => ({ id: w.id, name: w.name, type: 'wallet', what: kindLabel[w.kind], Icon: kindIcon[w.kind] })
  const all = [
    ...cards.map((c): PaySource => ({ id: c.id, name: c.name, type: 'card', what: 'Cartão de crédito', Icon: CreditCard })),
    ...wallets.filter((w) => w.kind !== 'meal_voucher').map(ofWallet),
    ...wallets.filter((w) => w.kind === 'meal_voucher').map(ofWallet),
  ]
  return all.sort((a, b) => Number(b.id === firstId) - Number(a.id === firstId)) // sort é estável
}

export function PayWith({ label, sources, value, onChange }: { label: string; sources: PaySource[]; value: string | undefined; onChange: (source: PaySource) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium">{label}</legend>
      <div className={chipRowClass}>
        {sources.map((s) => (
          <label key={s.id} className={cn(chipClass(s.id === value), 'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-accent')}>
            <input type="radio" name="pay_with" value={s.id} checked={s.id === value} onChange={() => onChange(s)} className="sr-only" />
            <s.Icon className="size-4 shrink-0 text-fog" aria-hidden />
            {s.name}
            <span className="sr-only">, {s.what}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
