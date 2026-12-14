import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { cn } from '@/lib/cn'
import type { Destination } from './destinations'

/**
 * Menu do avatar (celular): os destinos que não estão na barra inferior (`extra`), depois Família e Conta.
 * Se a tela atual é uma deste menu, o avatar mostra um ponto (a barra não tem aba ativa nesse caso).
 */
export function AccountMenu({ initial, extra = [] }: { initial: string; extra?: readonly Destination[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])
  const menuRoutes = [...extra.map((d) => d.to), '/familia', '/conta']
  const here = menuRoutes.some((to) => pathname === to || pathname.startsWith(`${to}/`))

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const onPointer = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  const item = ({ isActive }: { isActive: boolean }) =>
    cn('block rounded-field px-3 py-2.5 text-[0.95rem] font-medium', isActive ? 'bg-tide text-foam' : 'text-fog hover:bg-tide/60 hover:text-foam')

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Menu da conta"
        aria-expanded={open}
        aria-haspopup="true"
        aria-describedby={here ? 'account-menu-here' : undefined}
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-10 place-items-center rounded-full bg-tide font-display text-lg"
      >
        {initial}
        {here && <span data-testid="menu-here-dot" aria-hidden className="absolute right-0 top-0 size-3 rounded-full bg-accent ring-2 ring-abyss" />}
      </button>
      {here && <span id="account-menu-here" hidden>A tela atual está neste menu.</span>}
      {open && (
        <nav aria-label="Mais opções" className="absolute right-0 top-12 z-30 w-44 rounded-row border border-reef bg-harbor p-1.5">
          {extra.map((d) => <NavLink key={d.to} to={d.to} className={item}>{d.label}</NavLink>)}
          <NavLink to="/familia" className={item}>Família</NavLink>
          <NavLink to="/conta" className={item}>Conta</NavLink>
        </nav>
      )}
    </div>
  )
}
