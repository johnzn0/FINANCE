import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthContext'
import {
  archiveInvestment, createInvestment, deleteMovement, fetchInvestmentMembers, fetchInvestments, fetchMovements,
  recordMovement, recordValuation, removeMember, setMember, updateInvestment, updateMovement,
} from './api'
import type { NewInvestment, NewMovement } from './api'
import type { InvestmentPermission } from '@/types/domain'

export function useInvestments() {
  const { user } = useAuth()
  return useQuery({ queryKey: ['investments', user?.id], queryFn: () => fetchInvestments(user!.id), enabled: Boolean(user) })
}

export function useInvestmentMovements(investmentId: string) {
  return useQuery({ queryKey: ['investment-movements', investmentId], queryFn: () => fetchMovements(investmentId) })
}

export function useInvestmentMembers(investmentId: string, enabled: boolean) {
  return useQuery({ queryKey: ['investment-members', investmentId], queryFn: () => fetchInvestmentMembers(investmentId), enabled })
}

/** Movimentos com carteira mexem em saldos e lançamentos; por isso tudo é recarregado do banco. */
function useRefresh() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['investments', 'investment-movements', 'wallets', 'transactions'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
    )
}

/** Erro especial: o investimento foi criado, mas a posição inicial não. */
export class PartialCreateError extends Error {
  constructor(readonly investmentId: string, readonly cause: unknown) {
    super('partial_create')
  }
}

export function useCreateInvestment() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async ({ investment, initial }: { investment: NewInvestment; initial: Omit<NewMovement, 'investmentId'> | null }) => {
      const id = await createInvestment(investment)
      if (initial) {
        try {
          await recordMovement({ ...initial, investmentId: id })
        } catch (error) {
          throw new PartialCreateError(id, error)
        }
      }
      return id
    },
    onSettled: refresh,
  })
}

export function useUpdateInvestment() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: updateInvestment, onSuccess: refresh })
}

export function useArchiveInvestment() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: archiveInvestment, onSuccess: refresh })
}

export function useRecordMovement() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: recordMovement, onSuccess: refresh })
}

export function useUpdateMovement() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: updateMovement, onSuccess: refresh })
}

export function useDeleteMovement() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: deleteMovement, onSuccess: refresh })
}

export function useRecordValuation() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: recordValuation, onSuccess: refresh })
}

export function useSetMember(investmentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, permission }: { userId: string; permission: InvestmentPermission }) => setMember(investmentId, userId, permission),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['investment-members', investmentId] }), qc.invalidateQueries({ queryKey: ['investments'] })]),
  })
}

export function useRemoveMember(investmentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => removeMember(investmentId, userId),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['investment-members', investmentId] }), qc.invalidateQueries({ queryKey: ['investments'] })]),
  })
}
