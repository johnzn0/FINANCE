import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext'
import type { CardPermission } from '@/types/domain'
import {
  archiveCard, cancelPurchaseRemaining, createCard, createPurchase, deletePayment, deletePurchase, fetchCardInvoices,
  fetchCardMembers, fetchCards, fetchInvoiceEntries, fetchInvoicePayments, fetchMonthCardEntries, fetchPurchase,
  fetchPurchaseEntries, fetchUpcomingCardPurchases, payInvoice, previewPurchase, removeCardMember, setCardMember, updateCard, updatePurchase,
} from './api'
import type { PreviewInput } from './api'

export function useCards() {
  const { user } = useAuth()
  return useQuery({ queryKey: ['cards', user?.id], queryFn: () => fetchCards(user!.id), enabled: Boolean(user) })
}

export function useCardInvoices(cardId: string) {
  return useQuery({ queryKey: ['card-invoices', cardId], queryFn: () => fetchCardInvoices(cardId), enabled: Boolean(cardId) })
}

export function useInvoiceEntries(invoiceId: string | undefined) {
  return useQuery({ queryKey: ['card-entries', 'invoice', invoiceId], queryFn: () => fetchInvoiceEntries(invoiceId!), enabled: Boolean(invoiceId) })
}

export function useInvoicePayments(invoiceId: string | undefined) {
  return useQuery({ queryKey: ['card-payments', invoiceId], queryFn: () => fetchInvoicePayments(invoiceId!), enabled: Boolean(invoiceId) })
}

/** Parcelas do mês para o Histórico e o painel (despesa no mês da fatura). */
export function useMonthCardEntries(month: string) {
  const { user } = useAuth()
  return useQuery({ queryKey: ['card-entries', 'month', user?.id, month], queryFn: () => fetchMonthCardEntries(month), enabled: Boolean(user) })
}

/** Compras do mês que só viram despesa em faturas seguintes. */
export function useUpcomingCardPurchases(month: string) {
  const { user } = useAuth()
  return useQuery({ queryKey: ['card-entries', 'upcoming', user?.id, month], queryFn: () => fetchUpcomingCardPurchases(month), enabled: Boolean(user) })
}

export function usePurchase(id: string | null) {
  return useQuery({ queryKey: ['card-purchase', id], queryFn: () => fetchPurchase(id!), enabled: Boolean(id) })
}

export function usePurchaseEntries(id: string | null) {
  return useQuery({ queryKey: ['card-entries', 'purchase', id], queryFn: () => fetchPurchaseEntries(id!), enabled: Boolean(id) })
}

export function useCardMembers(cardId: string, enabled: boolean) {
  return useQuery({ queryKey: ['card-members', cardId], queryFn: () => fetchCardMembers(cardId), enabled })
}

/** Atrasa um valor que muda a cada tecla (evita uma consulta de prévia por dígito). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** Prévia vinda do banco; `null` desliga a consulta (campos ainda incompletos). */
export function usePurchasePreview(input: PreviewInput | null) {
  return useQuery({
    queryKey: ['card-preview', input],
    queryFn: () => previewPurchase(input!),
    enabled: input !== null,
    placeholderData: keepPreviousData,
    retry: false,
  })
}

/** Compras e pagamentos mexem em faturas, despesas do mês, saldos, lançamentos e avisos: tudo volta do banco. */
function useRefresh() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['cards', 'card-invoices', 'card-entries', 'card-payments', 'card-purchase', 'card-preview', 'wallets', 'transactions', 'notifications'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

export function useCreateCard() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: createCard, onSuccess: refresh })
}

export function useUpdateCard() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: updateCard, onSuccess: refresh })
}

export function useArchiveCard() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: archiveCard, onSuccess: refresh })
}

export function useCreatePurchase() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: createPurchase, onSuccess: refresh })
}

export function useUpdatePurchase() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: updatePurchase, onSuccess: refresh })
}

export function useDeletePurchase() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: deletePurchase, onSuccess: refresh })
}

export function useCancelPurchaseRemaining() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: cancelPurchaseRemaining, onSuccess: refresh })
}

export function usePayInvoice() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: payInvoice, onSuccess: refresh })
}

export function useDeletePayment() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: deletePayment, onSuccess: refresh })
}

export function useSetCardMember(cardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, permission }: { userId: string; permission: CardPermission }) => setCardMember(cardId, userId, permission),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['card-members', cardId] }), qc.invalidateQueries({ queryKey: ['cards'] })]),
  })
}

export function useRemoveCardMember(cardId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => removeCardMember(cardId, userId),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['card-members', cardId] }), qc.invalidateQueries({ queryKey: ['cards'] })]),
  })
}
