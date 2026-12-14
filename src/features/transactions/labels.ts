import type { Transaction } from '@/types/domain'

export const isTransfer = (t: Pick<Transaction, 'kind'>) => t.kind === 'transfer_in' || t.kind === 'transfer_out'

/** Dinheiro que vai para (ou volta de) um investimento: não é receita nem despesa de consumo. */
export const isInvestmentFlow = (t: Pick<Transaction, 'kind'>) => t.kind === 'investment_out' || t.kind === 'investment_in'

/** Pagamento de fatura de cartão: as despesas já contaram parcela a parcela no mês da fatura. */
export const isCardPayment = (t: Pick<Transaction, 'kind'>) => t.kind === 'card_payment'

/** Movimentações neutras para o orçamento do mês (não entram em receitas nem despesas). */
export const isNeutral = (t: Pick<Transaction, 'kind'>) => isTransfer(t) || isInvestmentFlow(t) || isCardPayment(t)

/** Sinal do ponto de vista da carteira: entra (+) ou sai (−). */
export const isInflow = (t: Pick<Transaction, 'kind'>) =>
  t.kind === 'income' || t.kind === 'transfer_in' || t.kind === 'investment_in'

export const kindText: Record<Transaction['kind'], string> = {
  income: 'Receita',
  expense: 'Despesa',
  transfer_in: 'Transferência recebida',
  transfer_out: 'Transferência enviada',
  investment_out: 'Aporte em investimento',
  investment_in: 'Resgate de investimento',
  card_payment: 'Pagamento de fatura',
}
