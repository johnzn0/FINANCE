import type { Transaction } from '@/types/domain'

export const isTransfer = (t: Pick<Transaction, 'kind'>) => t.kind === 'transfer_in' || t.kind === 'transfer_out'

/** Sinal do ponto de vista da carteira: entra (+) ou sai (−). */
export const isInflow = (t: Pick<Transaction, 'kind'>) => t.kind === 'income' || t.kind === 'transfer_in'

export const kindText: Record<Transaction['kind'], string> = {
  income: 'Receita',
  expense: 'Despesa',
  transfer_in: 'Transferência recebida',
  transfer_out: 'Transferência enviada',
}
