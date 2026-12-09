import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthContext'
import { acceptInvite, createFamily, createInvite, fetchMembers, fetchMembership, setCanCreateSharedWallets } from './api'

export function useMembership() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['membership', user?.id],
    queryFn: () => fetchMembership(user!.id),
    enabled: Boolean(user),
  })
}

/** Só funciona dentro de rotas protegidas por RequireFamily (onde o núcleo já existe). */
export function useFamily() {
  const { data } = useMembership()
  if (!data) throw new Error('useFamily usado fora de uma rota com núcleo familiar')
  return data
}

export function useFamilyMembers(familyId: string) {
  return useQuery({ queryKey: ['family-members', familyId], queryFn: () => fetchMembers(familyId) })
}

export function useCreateFamily() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createFamily,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['membership'] }),
  })
}

export function useAcceptInvite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: acceptInvite,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['membership'] }),
  })
}

export function useCreateInvite(familyId: string) {
  return useMutation({ mutationFn: () => createInvite(familyId) })
}

export function useSetSharedWalletPermission(familyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, value }: { userId: string; value: boolean }) => setCanCreateSharedWallets(familyId, userId, value),
    onSettled: () => qc.invalidateQueries({ queryKey: ['family-members', familyId] }),
  })
}
