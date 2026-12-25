import { useId } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { centsFromInput, formatCents } from '@/lib/money'
import { AUTOFOCUS_ATTR, controlClass, FieldShell } from './Field'

interface Props {
  label: string
  /** Valor em centavos (inteiro). */
  value: number
  onChange: (cents: number) => void
  error?: string | undefined
  hint?: ReactNode
  autoFocus?: boolean
  inline?: boolean
  /** Nome do campo no formulário; o valor enviado é sempre em centavos. */
  name?: string
}

export function MoneyField({ label, value, onChange, error, hint, autoFocus, inline, name = 'amount_cents' }: Props) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} inline={inline}>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        {...{ [AUTOFOCUS_ATTR]: autoFocus ? '' : undefined }}
        value={formatCents(value)}
        onChange={(e) => onChange(centsFromInput(e.target.value))}
        // Ao focar, o valor atual fica selecionado: digitar substitui (útil ao editar); apagar zera.
        onFocus={(e) => e.currentTarget.select()}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(controlClass, 'min-h-14 font-display text-3xl font-medium tabular-nums', inline && 'pl-20 text-right')}
      />
      <input type="hidden" name={name} value={value} />
    </FieldShell>
  )
}
