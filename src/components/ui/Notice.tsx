import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Mensagens de erro (assertivas) e de sucesso (educadas), sempre anunciadas a leitores de tela. */
export function Notice({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-row border px-4 py-3 text-sm',
        tone === 'error' ? 'border-coral/40 bg-coral/10 text-coral' : 'border-ledger/40 bg-ledger/10 text-ledger',
      )}
    >
      {children}
    </p>
  )
}
