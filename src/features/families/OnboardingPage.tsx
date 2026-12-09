import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { Logo } from '@/components/ui/Logo'
import { Notice } from '@/components/ui/Notice'
import { Splash } from '@/components/ui/Splash'
import { useAuth } from '@/features/auth/AuthContext'
import { friendlyError } from '@/lib/errors'
import { familyNameSchema, inviteCodeSchema, parseForm } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { useAcceptInvite, useCreateFamily, useMembership } from './hooks'

export function OnboardingPage() {
  const membership = useMembership()
  const { signOut } = useAuth()
  const create = useCreateFamily()
  const join = useAcceptInvite()
  const [createErrors, setCreateErrors] = useState<FieldErrors>({})
  const [joinErrors, setJoinErrors] = useState<FieldErrors>({})

  if (membership.isPending) return <Splash />
  if (membership.data) return <Navigate to="/" replace />

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = parseForm(familyNameSchema, e.currentTarget)
    if (!parsed.ok) return setCreateErrors(parsed.errors)
    setCreateErrors({})
    create.mutate(parsed.data.name)
  }

  function onJoin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = parseForm(inviteCodeSchema, e.currentTarget)
    if (!parsed.ok) return setJoinErrors(parsed.errors)
    setJoinErrors({})
    join.mutate(parsed.data.code)
  }

  return (
    <main className="mx-auto w-full max-w-xl px-5 py-10">
      <div className="flex items-center justify-between">
        <Logo />
        <Button variant="ghost" onClick={() => void signOut()}>
          Sair
        </Button>
      </div>

      <h1 className="mt-10 text-3xl font-semibold">Comece pelo núcleo da sua família</h1>
      <p className="mt-2 text-fog">
        O núcleo reúne as pessoas que organizam as finanças juntas. Cada pessoa tem suas carteiras privadas; ninguém vê o que é seu sem você permitir.
      </p>

      <section className="mt-8 rounded-sheet border border-reef bg-harbor p-6">
        <h2 className="text-lg font-semibold">Criar um núcleo</h2>
        <p className="mt-1 text-sm text-fog">Você será o administrador. Sua Conta principal é criada junto e só você enxerga.</p>
        <form onSubmit={onCreate} noValidate className="mt-5 space-y-4">
          <TextField label="Nome do núcleo" name="name" placeholder="Ex.: Família Silva" error={createErrors.name} />
          {create.isError && <Notice tone="error">{friendlyError(create.error)}</Notice>}
          <Button type="submit" loading={create.isPending}>
            Criar núcleo
          </Button>
        </form>
      </section>

      <section className="mt-5 rounded-sheet border border-reef bg-harbor p-6">
        <h2 className="text-lg font-semibold">Tenho um convite</h2>
        <p className="mt-1 text-sm text-fog">Peça o código ao administrador do núcleo.</p>
        <form onSubmit={onJoin} noValidate className="mt-5 space-y-4">
          <TextField
            label="Código do convite"
            name="code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX"
            error={joinErrors.code}
          />
          {join.isError && <Notice tone="error">{friendlyError(join.error)}</Notice>}
          <Button type="submit" variant="secondary" loading={join.isPending}>
            Entrar no núcleo
          </Button>
        </form>
      </section>
    </main>
  )
}
