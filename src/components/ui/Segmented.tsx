import { cn } from '@/lib/cn'

interface Option<T extends string> {
  value: T
  label: string
  disabled?: boolean
}

/** Escolha única em abas. São rádios nativos: as setas do teclado trocam a opção e o contorno marca a ativa. */
export function Segmented<T extends string>({ label, name, options, value, onChange, className }: {
  label: string
  name: string
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-1 rounded-field border border-reef bg-abyss p-0.5', className)}>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            'relative flex min-h-11 items-center justify-center rounded-[0.6rem] px-1 text-center text-sm font-medium transition-colors',
            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-accent',
            o.disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer',
            value === o.value ? 'bg-harbor text-foam ring-2 ring-inset ring-accent' : 'text-fog hover:text-foam',
          )}
        >
          <input type="radio" name={name} value={o.value} checked={value === o.value} disabled={o.disabled} onChange={() => onChange(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  )
}
