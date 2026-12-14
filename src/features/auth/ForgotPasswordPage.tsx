import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { friendlyError } from '@/lib/errors'
import { forgotPasswordSchema, parseForm } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { AuthLayout } from './AuthLayout'
import { useRequestPasswordReset } from './hooks'

/** Mesma mensagem exista ou não a conta: a tela nunca revela quais e-mails estão cadastrados. */
export const RESET_SENT_MESSAGE =
  'Se este e-mail tiver conta, enviamos um link para criar uma nova senha. Confira a caixa de entrada e o spam.'

export function ForgotPasswordPage() {
  const request = useRequestPasswordReset()
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [sent, setSent] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError('')
    const parsed = parseForm(forgotPasswordSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    try {
      await request.mutateAsync(parsed.data.email)
      setSent(true)
    } catch (error) {
      setFormError(friendlyError(error))
    }
  }

  const footer = (
    <Link to="/entrar" className="font-medium text-accent hover:underline">
      Voltar para entrar
    </Link>
  )

  if (sent) {
    return (
      <AuthLayout title="Confira seu e-mail" footer={footer}>
        <Notice tone="success">{RESET_SENT_MESSAGE}</Notice>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Esqueci minha senha" subtitle="Informe seu e-mail para receber um link de redefinição." footer={footer}>
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-5">
        <TextField label="E-mail" name="email" type="email" autoComplete="email" inputMode="email" error={errors.email} />
        {formError && <Notice tone="error">{formError}</Notice>}
        <Button type="submit" loading={request.isPending} className="w-full">
          Enviar link
        </Button>
      </form>
    </AuthLayout>
  )
}
