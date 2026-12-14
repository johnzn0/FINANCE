import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { friendlyError } from '@/lib/errors'
import { loginSchema, parseForm } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './AuthContext'

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as { from?: string; notice?: string } | null
  const from = state?.from ?? '/'
  const notice = state?.notice
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError('')
    const parsed = parseForm(loginSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    setPending(true)
    try {
      await signIn(parsed.data.email, parsed.data.password)
      void navigate(from, { replace: true })
    } catch (error) {
      setFormError(friendlyError(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthLayout
      title="Entrar"
      subtitle="Acesse as finanças da sua família."
      footer={
        <>
          Ainda não tem conta?{' '}
          <Link to="/cadastro" className="font-medium text-ledger hover:underline">
            Criar conta
          </Link>
        </>
      }
    >
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-5">
        {notice && <Notice tone="success">{notice}</Notice>}
        <TextField label="E-mail" name="email" type="email" autoComplete="email" inputMode="email" error={errors.email} />
        <div className="space-y-2">
          <TextField label="Senha" name="password" type="password" autoComplete="current-password" error={errors.password} />
          <p className="text-right text-sm">
            <Link to="/esqueci-senha" className="font-medium text-ledger hover:underline">
              Esqueci minha senha
            </Link>
          </p>
        </div>
        {formError && <Notice tone="error">{formError}</Notice>}
        <Button type="submit" loading={pending} className="w-full">
          Entrar
        </Button>
      </form>
    </AuthLayout>
  )
}
