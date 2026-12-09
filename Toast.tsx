import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

const ToastContext = createContext<((message: string) => void) | null>(null)

export function useToast() {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast deve ser usado dentro de <ToastProvider>')
  return show
}

/** Confirmação curta de ações (ex.: "Despesa registrada"), anunciada a leitores de tela. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)
  const show = useCallback((message: string) => setToast({ id: Date.now(), message }), [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const value = useMemo(() => show, [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-8">
        {toast && (
          <p key={toast.id} className="sheet pointer-events-auto rounded-full border border-ledger/40 bg-tide px-5 py-2.5 text-sm font-medium text-foam shadow-none">
            {toast.message}
          </p>
        )}
      </div>
    </ToastContext.Provider>
  )
}
