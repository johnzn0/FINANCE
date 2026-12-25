import { ChevronDown } from 'lucide-react'
import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export const controlClass =
  'block w-full min-h-11 rounded-field border bg-harbor px-3.5 text-foam placeholder:text-fog transition-colors ' +
  'border-fog/75 hover:border-fog focus-visible:border-accent aria-[invalid=true]:border-coral'

/** Marca o campo que recebe o foco quando a janela (Sheet) abre. */
export const AUTOFOCUS_ATTR = 'data-autofocus'

interface Shared {
  label: string
  error?: string | undefined
  hint?: ReactNode
  /** Rótulo dentro do campo, à esquerda: economiza uma linha em formulários curtos. */
  inline?: boolean | undefined
}

export function FieldShell({ id, label, error, hint, inline, children }: Shared & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      {inline ? (
        <div className="relative">
          <label htmlFor={id} className="pointer-events-none absolute inset-y-0 left-3.5 z-1 flex items-center text-sm text-fog">
            {label}
          </label>
          {children}
        </div>
      ) : (
        <>
          <label htmlFor={id} className="block text-sm font-medium text-foam">
            {label}
          </label>
          {children}
        </>
      )}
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

export function TextField({ label, error, hint, inline, className, autoFocus, ...rest }: Shared & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} inline={inline}>
      <input
        id={id}
        autoFocus={autoFocus}
        {...{ [AUTOFOCUS_ATTR]: autoFocus ? '' : undefined }}
        className={cn(controlClass, inline && 'pl-24 text-right', className)}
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

export function SelectField({ label, error, hint, inline, className, children, ...rest }: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} inline={inline}>
      <Select
        id={id}
        controlClassName={cn(inline && 'pl-24 text-right [text-align-last:right]', className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        {...rest}
      >
        {children}
      </Select>
    </FieldShell>
  )
}
