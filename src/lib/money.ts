/** Todo valor monetário do sistema é um inteiro em centavos. Só vira texto na hora de exibir. */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError('Valor em centavos deve ser um inteiro seguro')
  const text = brl.format(Math.abs(cents) / 100).replace(/\s/g, ' ')
  return cents < 0 ? `-${text}` : text
}

export const MAX_CENTS = 999_999_999_999

/**
 * Campo de valor "estilo banco": a pessoa digita só números e eles entram pela direita dos centavos
 * (3 → 0,03 · 35 → 0,35 · 3500 → 35,00). Aceita colar texto com R$, pontos e vírgula.
 */
export function centsFromInput(text: string): number {
  const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12)
  return digits ? Number(digits) : 0
}

/** Cor de um saldo: verde se positivo, vermelho se negativo, cor normal no zero. */
export function balanceTone(cents: number): 'text-ledger' | 'text-coral' | 'text-foam' {
  return cents > 0 ? 'text-ledger' : cents < 0 ? 'text-coral' : 'text-foam'
}
