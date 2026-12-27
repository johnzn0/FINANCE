import { ChevronRight, CreditCard, Settings2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/ui/LoadError'
import { Notice } from '@/components/ui/Notice'
import { cn } from '@/lib/cn'
import { dayLabel } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import type { AppNotification } from '@/types/domain'
import { useMarkNotificationsRead, useNotifications } from './hooks'
import { groupByDay, isLate, notificationDetail, notificationTitle } from './labels'

function NotificationRow({ notification: n, isNew }: { notification: AppNotification; isNew: boolean }) {
  const late = isLate(n)
  return (
    <li>
      <Link to={`/cartoes/${n.cardId}/faturas/${n.month}`} className="flex items-center gap-3 px-3.5 py-3 transition-colors hover:bg-tide/50">
        <span className="relative grid size-10 shrink-0 place-items-center rounded-field bg-tide" aria-hidden>
          <CreditCard className={cn('size-5', late ? 'text-coral' : 'text-fog')} />
          {isNew && <span className="absolute -right-1 -top-1 size-3 rounded-full bg-accent ring-2 ring-harbor" />}
        </span>
        <span className="min-w-0 flex-1">
          {isNew && <span className="sr-only">Novo</span>}
          <span className={cn('block break-words leading-snug', isNew ? 'font-semibold' : 'font-medium')}>{notificationTitle(n)}</span>
          <span className={cn('mt-0.5 block text-sm', late ? 'text-coral' : 'text-fog')}>{notificationDetail(n)}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-fog" aria-hidden />
      </Link>
    </li>
  )
}

/**
 * Central de avisos. Abrir a tela já marca tudo como lido (o sino zera), mas os que eram novos seguem
 * destacados até a pessoa sair, para ela saber o que mudou desde a última visita.
 */
export function NotificationsPage() {
  const notifications = useNotifications()
  const { mutate: markRead, isError: markFailed, error: markError } = useMarkNotificationsRead()
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const list = notifications.data

  useEffect(() => {
    const unread = (list ?? []).filter((n) => n.unread).map((n) => n.id)
    if (unread.length === 0) return
    setFresh((seen) => new Set([...seen, ...unread]))
    markRead(unread)
  }, [list, markRead])

  return (
    <div className="max-w-lg">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Avisos</h1>
        <Link to="/conta/notificacoes" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-accent hover:underline">
          <Settings2 className="size-4" aria-hidden />
          Configurar
        </Link>
      </div>

      <LoadError queries={[notifications]} className="mt-6" />
      {markFailed && <div className="mt-6"><Notice tone="error">Não foi possível marcar os avisos como lidos. {friendlyError(markError)}</Notice></div>}
      {notifications.isPending && <p className="mt-8 text-fog">Carregando…</p>}

      {list?.length === 0 && (
        <p className="mt-6 text-fog">Nenhum aviso por enquanto. Quando uma fatura estiver para fechar, para vencer ou vencida, o aviso aparece aqui.</p>
      )}

      {groupByDay(list ?? []).map(({ day, items }) => (
        <section key={day} aria-labelledby={`dia-${day}`} className="mt-5">
          <h2 id={`dia-${day}`} className="text-sm font-medium text-fog first-letter:uppercase">{dayLabel(day)}</h2>
          <ul className="mt-2 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {items.map((n) => <NotificationRow key={n.id} notification={n} isNew={n.unread || fresh.has(n.id)} />)}
          </ul>
        </section>
      ))}
    </div>
  )
}
