import type { CardExpenseEntry, Transaction } from '@/types/domain'
import { signedExpense } from '@/features/cards/labels'

/**
 * Receitas e despesas do mês. As despesas do cartão entram parcela a parcela (no mês da fatura) e o
 * pagamento da fatura (`card_payment`) NÃO entra: senão a mesma compra contaria duas vezes.
 */
export function monthTotals(txs: Pick<Transaction, 'kind' | 'amountCents'>[], card: Pick<CardExpenseEntry, 'kind' | 'amountCents'>[] = []) {
  const income = txs.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amountCents, 0)
  const walletExpense = txs.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amountCents, 0)
  const cardExpense = card.reduce((s, e) => s + signedExpense(e), 0)
  return { income, expense: walletExpense + cardExpense, cardExpense }
}
