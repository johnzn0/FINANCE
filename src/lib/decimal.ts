/**
 * Decimais exatos para quantidades (até 8 casas), sem ponto flutuante.
 * Um valor é um bigint multiplicado por 1e8: 12,5 → 1_250_000_000n.
 */
export type Dec = bigint
const FRAC = 8
const FACTOR = 10n ** BigInt(FRAC)
const MAX_INT_DIGITS = 16

/**
 * Lê "1.234,5678", "0,5", "10" ou "0.5". Com vírgula, o ponto é separador de milhar.
 * Sem vírgula, "1.234" (grupos de 3, sem começar em 0) é milhar; qualquer outro ponto é decimal.
 */
export function parseDecimal(input: string): Dec | null {
  const raw = input.trim().replace(/\s/g, '')
  if (!raw) return null
  let normalized: string
  if (raw.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(raw)) return null
    normalized = raw.replace(/\./g, '').replace(',', '.')
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(raw)) {
    normalized = raw.replace(/\./g, '')
  } else if (/^\d+(\.\d+)?$/.test(raw)) {
    normalized = raw
  } else {
    return null
  }
  const [int = '0', frac = ''] = normalized.split('.')
  if (int.length > MAX_INT_DIGITS || frac.length > FRAC) return null
  return BigInt(int) * FACTOR + BigInt(frac.padEnd(FRAC, '0') || '0')
}

/** Valor vindo da API (texto "12.34500000" ou número). Nulo vira zero. */
export function decFromApi(value: string | number | null | undefined): Dec {
  if (value === null || value === undefined || value === '') return 0n
  const text = typeof value === 'number' ? value.toFixed(FRAC) : value
  const [int = '0', frac = ''] = text.split('.')
  return BigInt(int) * FACTOR + BigInt(frac.slice(0, FRAC).padEnd(FRAC, '0') || '0')
}

/** Texto aceito pela API: "0.12345678". */
export function toPlainString(d: Dec): string {
  const int = d / FACTOR
  const frac = (d % FACTOR).toString().padStart(FRAC, '0')
  return `${int}.${frac}`
}

/** Exibição em português, sem zeros à direita: 1234,5. */
export function formatDecimal(d: Dec, maxFrac = FRAC): string {
  const int = d / FACTOR
  const frac = (d % FACTOR).toString().padStart(FRAC, '0').slice(0, maxFrac).replace(/0+$/, '')
  const grouped = int.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return frac ? `${grouped},${frac}` : grouped
}

/** quantidade × preço unitário (em centavos) → total em centavos, meio para cima. */
export function mulToCents(qty: Dec, unitPriceCents: number): number {
  return Number((qty * BigInt(unitPriceCents) + FACTOR / 2n) / FACTOR)
}

/** total em centavos ÷ quantidade → preço unitário em centavos, meio para cima. */
export function divToCents(totalCents: number, qty: Dec): number {
  if (qty <= 0n) return 0
  return Number((BigInt(totalCents) * FACTOR + qty / 2n) / qty)
}

/** Preço em reais (decimal) → centavos como texto exato: 38,45 → "3845.00000000". */
export function reaisToCentsPlain(reais: Dec): string {
  return toPlainString(reais * 100n)
}
