import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  loading?: boolean
}

const variants: Record<Variant, string> = {
  primary: 'bg-ledger text-ledger-ink hover:bg-ledger-deep font-semibold',
  secondary: 'bg-tide text-foam border border-reef hover:bg-reef/60 font-medium',
  ghost: 'text-fog hover:text-foam hover:bg-tide font-medium',
  danger: 'bg-coral/15 text-coral border border-coral/40 hover:bg-coral/25 font-medium',
}

export function Button({ variant = 'primary', loading = false, className, children, disabled, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-field px-5 text-[0.95rem] transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-60',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}
