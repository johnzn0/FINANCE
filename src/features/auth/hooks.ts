import { useMutation, useQuery } from '@tanstack/react-query'
import { hasRecoverySession, requestPasswordReset, updatePasswordAndSignOut } from './api'

export function useRequestPasswordReset() {
  return useMutation({ mutationFn: requestPasswordReset })
}

/** Verifica uma vez, ao abrir a tela, se a página veio de um link de recuperação válido. */
export function useRecoverySession() {
  return useQuery({
    queryKey: ['auth', 'recovery-session'],
    queryFn: hasRecoverySession,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

export function useUpdatePassword() {
  return useMutation({ mutationFn: updatePasswordAndSignOut })
}
