import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthContext'
import type { AppNotification, NotificationPreferences } from '@/types/domain'
import { fetchNotificationPreferences, fetchNotifications, markNotificationsRead, saveNotificationPreferences } from './api'

const SAVE_KEY = ['save-notification-preferences']

/** Avisos do sino e da tela Avisos (a mesma consulta). Mudam por dia ou quando a fatura muda. */
export function useNotifications() {
  const { user } = useAuth()
  return useQuery({ queryKey: ['notifications', user?.id], queryFn: fetchNotifications, enabled: Boolean(user), staleTime: 5 * 60_000 })
}

/** O sino zera na hora; se o envio falhar, a próxima leitura traz os avisos como novos de novo. */
export function useMarkNotificationsRead() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: markNotificationsRead,
    onMutate: (ids) => {
      qc.setQueryData<AppNotification[]>(['notifications', user?.id], (list) => list?.map((n) => (ids.includes(n.id) ? { ...n, unread: false } : n)))
    },
  })
}

export function useNotificationPreferences() {
  const { user } = useAuth()
  return useQuery({ queryKey: ['notification-preferences', user?.id], queryFn: fetchNotificationPreferences, enabled: Boolean(user) })
}

/** A chave muda na hora. Toques seguidos são enviados em ordem (scope), e só o último busca a versão do banco. */
export function useSaveNotificationPreferences() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const key = ['notification-preferences', user?.id]
  return useMutation({
    mutationKey: SAVE_KEY,
    scope: { id: 'notification-preferences' },
    mutationFn: saveNotificationPreferences,
    onMutate: async (next: NotificationPreferences) => {
      await qc.cancelQueries({ queryKey: key })
      qc.setQueryData(key, next)
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: SAVE_KEY }) > 1) return
      return Promise.all([qc.invalidateQueries({ queryKey: ['notification-preferences'] }), qc.invalidateQueries({ queryKey: ['notifications'] })])
    },
  })
}
