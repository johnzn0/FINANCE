import { ChevronDown } from 'lucide-react'
import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export const controlClass =
  'block w-full min-h-11 rounded-field border bg-harbor px-3.5 text-foam placeholder:text-fog transition-colors ' +
  'border-fog/75 hover:border-fog focus-visible:border-accent aria-[invalid=true]:border-coral'

interface Shared {
  label: string
  error?: string | undefined
  hint?: ReactNode
}

export function FieldShell({ id, label, error, hint, children }: Shared & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foam">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-sm text-fog">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}
    </div>
  )
}

export function TextField({ label, error, hint, className, ...rest }: Shared & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <input
        id={id}
        className={cn(controlClass, className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        {...rest}
      />
    </FieldShell>
  )
}

/** <select> nativo com a mesma seta em todo o app. `className` posiciona o conjunto; `controlClassName`, o campo. */
export function Select({ className, controlClassName, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { controlClassName?: string }) {
  return (
    <div className={cn('relative', className)}>
      <select className={cn(controlClass, 'appearance-none truncate pr-10', controlClassName)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-fog" aria-hidden />
    </div>
  )
}

export function SelectField({ label, error, hint, className, children, ...rest }: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <Select
        id={id}
        controlClassName={className}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        {...rest}
      >
        {children}
      </Select>
    </FieldShell>
  )
}
