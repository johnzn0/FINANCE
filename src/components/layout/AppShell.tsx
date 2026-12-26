import { CreditCard, History, House, Plus, TrendingUp, Users, UserRound, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { AccountMenu } from './AccountMenu'
import { enabledDestinations } from './destinations'
import { Button } from '@/components/ui/Button'
import { Logo } from '@/components/ui/Logo'
import { ToastProvider } from '@/components/ui/Toast'
import { useProfile } from '@/features/account/hooks'
import { useAuth } from '@/features/auth/AuthContext'
import { useFamily } from '@/features/families/hooks'
import { NotificationBell } from '@/features/notifications/NotificationBell'
import { NewTransactionContext } from '@/features/transactions/sheetContext'
import type { TransactionMode } from '@/features/transactions/sheetContext'
import { TransactionSheet } from '@/features/transactions/TransactionSheet'
import { cn } from '@/lib/cn'
import { useNavSlots } from '@/lib/navPrefs'

const items = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/historico', label: 'Histórico', icon: History, end: false },
  { to: '/carteiras', label: 'Carteiras', icon: Wallet, end: false },
  { to: '/investimentos', label: 'Investimentos', icon: TrendingUp, end: false },
  { to: '/cartoes', label: 'Cartões', icon: CreditCard, end: false },
  { to: '/familia', label: 'Família', icon: Users, end: false },
  { to: '/conta', label: 'Conta', icon: UserRound, end: false },
]

// Celular: Início e Histórico fixos à esquerda; as duas vagas da direita são escolhidas na Conta
// (Barra inferior). O que não estiver na barra vai para o menu do avatar.
const mobileLeft = items.slice(0, 2)

// No celular, estas telas põem o próprio título na linha do avatar (ganham uma linha de altura).
const inlineHeader = ['/', '/historico']

function MobileTab({ to, label, short, icon: Icon, end = false }: { to: string; label: string; short?: string | undefined; icon: LucideIcon; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cn('flex min-w-0 flex-col items-center gap-1 px-0 py-2.5 text-[0.625rem] font-medium min-[340px]:px-0.5 min-[340px]:text-[0.6875rem]', isActive ? 'text-accent' : 'text-fog')}>
      <Icon className="size-5" aria-hidden />
      {short ?? label}
    </NavLink>
  )
}

export function AppShell() {
  const family = useFamily()
  const { user } = useAuth()
  const profile = useProfile()
  const [sheet, setSheet] = useState<{ open: boolean; mode: TransactionMode }>({ open: false, mode: 'expense' })
  const openNew = useCallback((mode: TransactionMode = 'expense') => setSheet({ open: true, mode }), [])
  const ctx = useMemo(() => openNew, [openNew])
  const slots = useNavSlots()
  const inline = inlineHeader.includes(useLocation().pathname)
  const available = enabledDestinations()
  const mobileRight = slots.map((to) => available.find((d) => d.to === to)).filter((d) => d !== undefined)
  const inMenu = available.filter((d) => !slots.includes(d.to))
  const initial = (profile.data?.displayName || user?.email || '?').charAt(0).toUpperCase()

  return (
    <ToastProvider>
      <NewTransactionContext.Provider value={ctx}>
        <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
          {/* Navegação lateral (telas médias e grandes) */}
          <aside className="sticky top-0 hidden h-dvh flex-col border-r border-reef/70 bg-harbor px-4 py-6 md:flex">
            <div className="flex items-center justify-between pl-2">
              <Logo />
              <NotificationBell ring="ring-harbor" />
            </div>
            <Button className="mt-8 w-full" onClick={() => openNew()}>
              <Plus className="size-4" aria-hidden />
              Novo lançamento
            </Button>
            <nav aria-label="Principal" className="mt-6 flex flex-col gap-1">
              {items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn('flex items-center gap-3 rounded-field px-3 py-2.5 text-[0.95rem] font-medium transition-colors', isActive ? 'bg-tide text-foam' : 'text-fog hover:bg-tide/60 hover:text-foam')
                  }
                >
                  <Icon className="size-5" aria-hidden />
                  {label}
                </NavLink>
              ))}
            </nav>
            <p className="mt-auto truncate px-3 text-sm text-fog" title={family.familyName}>
              {family.familyName}
            </p>
          </aside>

          <main className={cn('relative mx-auto w-full max-w-3xl px-5 pb-32 md:px-10 md:pb-16 md:pt-12', inline ? 'pt-4' : 'pt-8')}>
            <div className={cn('md:hidden', inline ? 'absolute right-5 top-4' : 'mb-8 flex items-center justify-between')}>
              {!inline && <Logo />}
              <div className="flex items-center gap-1">
                <NotificationBell />
                <AccountMenu initial={initial} extra={inMenu} />
              </div>
            </div>
            <Outlet />
          </main>

          {/* Navegação inferior (celular) com o botão de novo lançamento no centro */}
          <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-[1fr_1fr_3.5rem_1fr_1fr] items-center border-t min-[340px]:grid-cols-[1fr_1fr_4rem_1fr_1fr] border-reef/70 bg-harbor/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
            {mobileLeft.map((i) => <MobileTab key={i.to} {...i} />)}
            <button
              type="button"
              onClick={() => openNew()}
              aria-label="Novo lançamento"
              className="mx-auto -mt-6 grid size-14 place-items-center rounded-full bg-accent text-accent-ink ring-4 ring-harbor transition-colors hover:bg-accent-deep"
            >
              <Plus className="size-7" aria-hidden />
            </button>
            {mobileRight.map((i) => <MobileTab key={i.to} {...i} />)}
          </nav>
        </div>

        <TransactionSheet open={sheet.open} mode={sheet.mode} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
      </NewTransactionContext.Provider>
    </ToastProvider>
  )
}
