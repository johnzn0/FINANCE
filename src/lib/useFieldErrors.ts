import { useCallback, useState } from 'react'
import type { FieldErrors } from './schemas'

/** Erros por campo; o erro de um campo some assim que a pessoa volta a mexer nele. */
export function useFieldErrors() {
  const [errors, setErrors] = useState<FieldErrors>({})
  const clear = useCallback((name: string) => {
    if (!name) return
    setErrors((prev) => {
      if (!(name in prev)) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }, [])
  return { errors, setErrors, clear }
}

/** Nome do campo que gerou um evento de formulário ('' se não for um campo). */
export function fieldNameOf(target: EventTarget): string {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement
    ? target.name
    : ''
}
