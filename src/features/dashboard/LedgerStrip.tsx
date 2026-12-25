import { formatCents } from '@/lib/money'

export interface StripPart {
  label: string
  cents: number
  /** Variável CSS da cor, a mesma do marcador na legenda. */
  color: string
}

/**
 * Faixa proporcional do saldo: um trecho para cada parte com saldo positivo. Mostra de relance quanto do
 * total é dinheiro e quanto é vale; a legenda logo abaixo dá os valores.
 */
export function LedgerStrip({ parts }: { parts: StripPart[] }) {
  const positive = parts.filter((p) => p.cents > 0)
  return (
    <div
      className="flex h-2.5 w-full gap-1 overflow-hidden rounded-full bg-tide"
      role="img"
      aria-label={positive.length === 0 ? 'Nenhum saldo positivo' : positive.map((p) => `${p.label}: ${formatCents(p.cents)}`).join('; ')}
    >
      {positive.map((p, i) => (
        <span
          key={p.label}
          className="strip-segment h-full rounded-full"
          style={{ flexGrow: p.cents, background: p.color, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  )
}
