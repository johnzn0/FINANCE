import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthContext'
import { createWallet, fetchWallets } from './api'

export function useWallets() {
  const { user } = useAuth()
  return useQuery({ queryKey: ['wallets', user?.id], queryFn: () => fetchWallets(user!.id), enabled: Boolean(user) })
}

export function useCreateWallet() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createWallet,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wallets'] }),
  })
}
