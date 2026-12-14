import { decFromApi, formatDecimal } from '@/lib/decimal'
import { formatCents } from '@/lib/money'
import type { Dec } from '@/lib/decimal'

/** Quantidade (decimal exato em texto) → "1.234,5". */
export const formatQuantity = (q: string): string => formatDecimal(decFromApi(q))

/** Preço unitário em centavos (texto decimal) → "R$ 25,33" (2 a 4 casas, sem zeros inúteis). */
export function formatUnitPrice(centsText: string | null): string {
  if (centsText === null) return '—'
  const reais: Dec = decFromApi(centsText) / 100n
  const text = formatDecimal(reais, 4)
  const [int = '0', frac = ''] = text.split(',')
  return `R$ ${int},${frac.padEnd(2, '0')}`
}

/** Resultado com sinal explícito: +R$ 10,00 / −R$ 5,00. */
export function formatSigned(cents: number): string {
  if (cents === 0) return formatCents(0)
  return `${cents > 0 ? '+' : '−'}${formatCents(Math.abs(cents))}`
}
