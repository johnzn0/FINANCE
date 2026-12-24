import type { CardExpenseEntry, Transaction } from '@/types/domain'

/** Um item do Histórico: lançamento de carteira ou parcela de cartão (datada no vencimento da fatura). */
export type HistoryItem = { type: 'tx'; day: string; t: Transaction } | { type: 'card'; day: string; e: CardExpenseEntry }

/** Junta lançamentos e parcelas do mais recente para o mais antigo (no mesmo dia, lançamentos primeiro). */
export function mergeEntries(txs: Transaction[], card: CardExpenseEntry[]): HistoryItem[] {
  const items: HistoryItem[] = [
    ...txs.map((t): HistoryItem => ({ type: 'tx', day: t.occurredOn, t })),
    ...card.map((e): HistoryItem => ({ type: 'card', day: e.entryOn, e })),
  ]
  return items.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)) // sort é estável
}
