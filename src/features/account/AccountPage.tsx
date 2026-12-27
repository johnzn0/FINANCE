import { Bell, ChevronRight, Tags } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { useAuth } from '@/features/auth/AuthContext'
import { friendlyError } from '@/lib/errors'
import { parseForm, profileNameSchema } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { useProfile, useUpdateProfileName } from './hooks'
import { NavPicker } from './NavPicker'
import { ThemePicker } from './ThemePicker'

function SettingLink({ to, icon: Icon, title, text }: { to: string; icon: LucideIcon; title: string; text: string }) {
  return (
    <Link to={to} className="flex items-center gap-4 rounded-row border border-reef bg-harbor px-4 py-3.5 transition-colors hover:bg-tide/50">
      <Icon className="size-5 shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-fog">{text}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-fog" aria-hidden />
    </Link>
  )
}

export function AccountPage() {
  const { user, signOut } = useAuth()
  const profile = useProfile()
  const update = useUpdateProfileName()
  const [errors, setErrors] = useState<FieldErrors>({})
  const [signOutError, setSignOutError] = useState('')

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = parseForm(profileNameSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    update.mutate(parsed.data.name)
  }

  async function onSignOut() {
    try {
      await signOut()
    } catch (error) {
      setSignOutError(friendlyError(error))
    }
  }

  return (
    <div className="max-w-lg">
      <h1 className="text-3xl font-semibold">Conta</h1>
      <p className="mt-1 text-fog">{user?.email}</p>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-4">
        {/* key força o campo a reiniciar quando o nome carregado muda */}
        <TextField key={profile.data?.displayName} label="Seu nome" name="name" autoComplete="name" defaultValue={profile.data?.displayName ?? ''} error={errors.name} />
        {update.isError && <Notice tone="error">{friendlyError(update.error)}</Notice>}
        {update.isSuccess && <Notice tone="success">Nome atualizado.</Notice>}
        <Button type="submit" loading={update.isPending}>
          Salvar nome
        </Button>
      </form>

      <div className="mt-12 space-y-3 border-t border-reef pt-6">
        <SettingLink to="/conta/categorias" icon={Tags} title="Categorias" text="Criar, editar e arquivar as categorias do núcleo" />
        <SettingLink to="/conta/notificacoes" icon={Bell} title="Notificações" text="Escolher quais avisos você recebe" />
      </div>

      <div className="mt-12 border-t border-reef pt-6">
        <ThemePicker />
      </div>

      {/* só faz sentido no celular, onde a barra inferior existe */}
      <div className="mt-12 border-t border-reef pt-6 md:hidden">
        <NavPicker />
      </div>

      <div className="mt-12 border-t border-reef pt-6">
        {signOutError && <div className="mb-3"><Notice tone="error">{signOutError}</Notice></div>}
        <Button variant="secondary" onClick={() => void onSignOut()}>
          Sair da conta
        </Button>
      </div>
    </div>
  )
}
