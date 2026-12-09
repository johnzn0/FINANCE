import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { friendlyError } from '@/lib/errors'
import { parseForm, signUpSchema } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './AuthContext'

export function SignUpPage() {
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError('')
    const parsed = parseForm(signUpSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    setPending(true)
    try {
      const { needsConfirmation } = await signUp(parsed.data)
      if (needsConfirmation) setConfirmEmail(parsed.data.email)
      else void navigate('/', { replace: true })
    } catch (error) {
      setFormError(friendlyError(error))
    } finally {
      setPending(false)
    }
  }

  if (confirmEmail) {
    return (
      <AuthLayout
        title="Confirme seu e-mail"
        footer={
          <Link to="/entrar" className="font-medium text-ledger hover:underline">
            Já confirmei, quero entrar
          </Link>
        }
      >
        <Notice tone="success">
          Enviamos um link de confirmação para {confirmEmail}. Abra a mensagem para ativar sua conta e depois entre.
        </Notice>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Criar conta"
      subtitle="Leva menos de um minuto."
      footer={
        <>
          Já tem conta?{' '}
          <Link to="/entrar" className="font-medium text-ledger hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-5">
        <TextField label="Seu nome" name="name" autoComplete="name" error={errors.name} />
        <TextField label="E-mail" name="email" type="email" autoComplete="email" inputMode="email" error={errors.email} />
        <TextField
          label="Senha"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="Mínimo de 8 caracteres."
          error={errors.password}
        />
        {formError && <Notice tone="error">{formError}</Notice>}
        <Button type="submit" loading={pending} className="w-full">
          Criar conta
        </Button>
      </form>
    </AuthLayout>
  )
}
