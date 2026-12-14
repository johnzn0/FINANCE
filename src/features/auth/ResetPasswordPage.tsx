import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { Splash } from '@/components/ui/Splash'
import { friendlyError } from '@/lib/errors'
import { PASSWORD_MIN, parseForm, resetPasswordSchema } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { AuthLayout } from './AuthLayout'
import { useRecoverySession, useUpdatePassword } from './hooks'

export const PASSWORD_CHANGED_MESSAGE = 'Senha alterada. Entre com a nova senha.'

const backToLogin = (
  <Link to="/entrar" className="font-medium text-accent hover:underline">
    Voltar para entrar
  </Link>
)

export function ResetPasswordPage() {
  const recovery = useRecoverySession()
  const update = useUpdatePassword()
  const navigate = useNavigate()
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError('')
    const parsed = parseForm(resetPasswordSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    try {
      await update.mutateAsync(parsed.data.password)
      void navigate('/entrar', { replace: true, state: { notice: PASSWORD_CHANGED_MESSAGE } })
    } catch (error) {
      setFormError(friendlyError(error))
    }
  }

  if (recovery.isPending) return <Splash />

  if (!recovery.data) {
    return (
      <AuthLayout title="Link inválido ou expirado" footer={backToLogin}>
        <div className="space-y-5">
          <Notice tone="error">
            Este link de redefinição não é válido ou já expirou. Os links valem por pouco tempo e só podem ser usados uma vez.
          </Notice>
          <Link
            to="/esqueci-senha"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-field bg-accent px-5 font-semibold text-accent-ink hover:bg-accent-deep"
          >
            Pedir outro link
          </Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Criar nova senha" subtitle="Escolha uma senha que você não usa em outros sites." footer={backToLogin}>
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-5">
        <TextField
          label="Nova senha"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={`Mínimo de ${PASSWORD_MIN} caracteres.`}
          error={errors.password}
        />
        <TextField
          label="Confirmar nova senha"
          name="password_confirm"
          type="password"
          autoComplete="new-password"
          error={errors.password_confirm}
        />
        {formError && <Notice tone="error">{formError}</Notice>}
        <Button type="submit" loading={update.isPending} className="w-full">
          Salvar nova senha
        </Button>
      </form>
    </AuthLayout>
  )
}
