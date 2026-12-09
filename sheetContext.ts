import { createContext, useContext } from 'react'

export type TransactionMode = 'expense' | 'income' | 'transfer'

export const NewTransactionContext = createContext<((mode?: TransactionMode) => void) | null>(null)

/** Abre a janela de novo lançamento de qualquer tela do app. */
export function useNewTransaction() {
  const open = useContext(NewTransactionContext)
  if (!open) throw new Error('useNewTransaction deve ser usado dentro do AppShell')
  return open
}
