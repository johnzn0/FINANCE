import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { cn } from '@/lib/cn'

/** Menu do avatar (celular): Cartões, Família e Conta, que saíram da barra inferior para dar lugar a Investimentos. */
export function AccountMenu({ initial }: { initial: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])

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
        onClick={() => setOpen((o) => !o)}
        className="grid size-10 place-items-center rounded-full bg-tide font-display text-lg"
      >
        {initial}
      </button>
      {open && (
        <nav aria-label="Mais opções" className="absolute right-0 top-12 z-30 w-44 rounded-row border border-reef bg-harbor p-1.5">
          <NavLink to="/cartoes" className={item}>Cartões</NavLink>
          <NavLink to="/familia" className={item}>Família</NavLink>
          <NavLink to="/conta" className={item}>Conta</NavLink>
        </nav>
      )}
    </div>
  )
}
