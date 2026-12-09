import { formatCents } from '@/lib/money'
import { kindColor, kindLabel } from '@/features/wallets/labels'
import type { Wallet } from '@/types/domain'

/**
 * Faixa proporcional do saldo: cada carteira com saldo positivo ocupa um trecho, na cor do seu tipo.
 * Mostra de relance de onde vem o dinheiro, sem misturar vale e conta no cálculo de cada carteira.
 */
export function LedgerStrip({ wallets }: { wallets: Wallet[] }) {
  const positive = wallets.filter((w) => w.balanceCents > 0)
  const total = positive.reduce((sum, w) => sum + w.balanceCents, 0)

  return (
    <div
      className="flex h-3 w-full gap-1 overflow-hidden rounded-full bg-tide"
      role="img"
      aria-label={
        total === 0
          ? 'Nenhuma carteira com saldo positivo'
          : positive.map((w) => `${w.name}: ${formatCents(w.balanceCents)}`).join('; ')
      }
    >
      {positive.map((w, i) => (
        <span
          key={w.id}
          title={`${w.name} (${kindLabel[w.kind]})`}
          className="strip-segment h-full rounded-full"
          style={{ flexGrow: w.balanceCents, background: kindColor[w.kind], animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  )
}
