import { cn } from '@/lib/cn'

/** Chave liga/desliga. O rótulo é lido por leitores de tela; o texto visível fica ao lado. */
export function Switch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-7 w-12 shrink-0 rounded-full border transition-colors disabled:opacity-50',
        checked ? 'border-accent bg-accent' : 'border-reef bg-tide',
      )}
    >
      <span className={cn('absolute top-0.5 size-5 rounded-full transition-all', checked ? 'left-[1.5rem] bg-accent-ink' : 'left-0.5 bg-fog')} />
    </button>
  )
}
