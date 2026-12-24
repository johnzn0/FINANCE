import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthContext'
import { fetchCategories } from '@/features/categories/api'
import { createTransaction, createTransfer, deleteTransaction, fetchMonthTransactions, updateTransaction } from './api'

export function useMonthTransactions(month: string) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['transactions', user?.id, month],
    queryFn: () => fetchMonthTransactions(month),
    enabled: Boolean(user),
  })
}

export function useCategories() {
  const { user } = useAuth()
  return useQuery({ queryKey: ['categories', user?.id], queryFn: fetchCategories, enabled: Boolean(user), staleTime: 5 * 60_000 })
}

/** Qualquer escrita muda lançamentos e saldos: os dois são recarregados do banco (fonte da verdade). */
function useRefreshMoney() {
  const qc = useQueryClient()
  return () =>
    Promise.all([qc.invalidateQueries({ queryKey: ['transactions'] }), qc.invalidateQueries({ queryKey: ['wallets'] })])
}

export function useCreateTransaction() {
  const refresh = useRefreshMoney()
  return useMutation({ mutationFn: createTransaction, onSuccess: refresh })
}

export function useCreateTransfer() {
  const refresh = useRefreshMoney()
  return useMutation({ mutationFn: createTransfer, onSuccess: refresh })
}

export function useUpdateTransaction() {
  const refresh = useRefreshMoney()
  return useMutation({ mutationFn: updateTransaction, onSuccess: refresh })
}

export function useDeleteTransaction() {
  const refresh = useRefreshMoney()
  return useMutation({ mutationFn: deleteTransaction, onSuccess: refresh })
}
