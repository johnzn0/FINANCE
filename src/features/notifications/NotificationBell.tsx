import { Bell } from 'lucide-react'
import { NavLink } from 'react-router'
import { cn } from '@/lib/cn'
import { useNotifications } from './hooks'
import { badgeText } from './labels'

/** Atalho para Avisos com a contagem dos não lidos. `ring` é a cor de fundo onde o sino está. */
export function NotificationBell({ ring = 'ring-abyss' }: { ring?: string }) {
  const { data } = useNotifications()
  const unread = data?.filter((n) => n.unread).length ?? 0
  const name = unread === 0 ? 'Avisos' : `Avisos, ${unread} ${unread === 1 ? 'não lido' : 'não lidos'}`
  return (
    <NavLink
      to="/avisos"
      aria-label={name}
      className={({ isActive }) => cn('relative grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:text-foam', isActive ? 'text-accent' : 'text-fog')}
    >
      <Bell className="size-6" aria-hidden />
      {unread > 0 && (
        <span className={cn('absolute right-0 top-0 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-accent px-1 text-[0.6875rem] font-semibold tabular-nums text-accent-ink ring-2', ring)}>
          {badgeText(unread)}
        </span>
      )}
    </NavLink>
  )
}
