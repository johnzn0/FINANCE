import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { useAuth } from '@/features/auth/AuthContext'
import { cn } from '@/lib/cn'
import { friendlyError } from '@/lib/errors'
import { formatInviteCode } from '@/lib/schemas'
import { useCreateInvite, useFamily, useFamilyMembers, useSetSharedWalletPermission } from './hooks'

function InviteBox({ familyId }: { familyId: string }) {
  const invite = useCreateInvite(familyId)
  const [copied, setCopied] = useState(false)
  const code = invite.data ? formatInviteCode(invite.data) : null

  async function copy() {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* sem permissão de área de transferência: a pessoa ainda pode selecionar o código na tela */
    }
  }

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">Convidar alguém</h2>
      <p className="mt-1 text-sm text-fog">Gere um código e envie para a pessoa. Ele vale por 7 dias e só pode ser usado uma vez.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" loading={invite.isPending} onClick={() => invite.mutate()}>
          {code ? 'Gerar outro código' : 'Gerar código de convite'}
        </Button>
        {code && (
          <div className="flex items-center gap-2 rounded-field border border-reef bg-harbor py-1.5 pl-4 pr-1.5">
            <code className="select-all font-display text-lg tracking-wider">{code}</code>
            <Button variant="ghost" className="min-h-9 px-3" onClick={() => void copy()} aria-label="Copiar código">
              {copied ? <Check className="size-4 text-ledger" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
        )}
      </div>
      {invite.isError && (
        <div className="mt-3">
          <Notice tone="error">{friendlyError(invite.error)}</Notice>
        </div>
      )}
    </section>
  )
}

function PermissionSwitch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-7 w-12 shrink-0 rounded-full border transition-colors disabled:opacity-50',
        checked ? 'border-ledger bg-ledger' : 'border-reef bg-tide',
      )}
    >
      <span className={cn('absolute top-0.5 size-5 rounded-full transition-all', checked ? 'left-[1.5rem] bg-ledger-ink' : 'left-0.5 bg-fog')} />
    </button>
  )
}

export function FamilyPage() {
  const family = useFamily()
  const { user } = useAuth()
  const members = useFamilyMembers(family.familyId)
  const setPermission = useSetSharedWalletPermission(family.familyId)
  const isAdmin = family.role === 'admin'

  return (
    <div>
      <h1 className="text-3xl font-semibold">{family.familyName}</h1>
      <p className="mt-1 text-fog">
        {isAdmin ? 'Você é o administrador deste núcleo.' : 'Você é integrante deste núcleo.'} O administrador gerencia as pessoas, mas não vê carteiras privadas de ninguém.
      </p>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Integrantes</h2>
        {members.isPending && <p className="mt-3 text-fog">Carregando…</p>}
        {members.isError && <div className="mt-3"><Notice tone="error">{friendlyError(members.error)}</Notice></div>}
        <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
          {members.data?.map((m) => (
            <li key={m.userId} className="flex items-center gap-4 px-4 py-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tide font-display text-lg" aria-hidden>
                {m.displayName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {m.displayName}
                  {m.userId === user?.id && <span className="font-normal text-fog"> (você)</span>}
                </p>
                <p className="text-sm text-fog">
                  {m.role === 'admin' ? 'Administrador' : m.canCreateSharedWallets ? 'Integrante · pode criar carteiras compartilhadas' : 'Integrante'}
                </p>
              </div>
              {isAdmin && m.role === 'member' && (
                <PermissionSwitch
                  checked={m.canCreateSharedWallets}
                  disabled={setPermission.isPending}
                  label={`Permitir que ${m.displayName} crie carteiras compartilhadas`}
                  onChange={(value) => setPermission.mutate({ userId: m.userId, value })}
                />
              )}
            </li>
          ))}
        </ul>
        {isAdmin && members.data?.some((m) => m.role === 'member') && (
          <p className="mt-2 text-sm text-fog">O botão ao lado de cada integrante libera a criação de carteiras compartilhadas.</p>
        )}
        {setPermission.isError && <div className="mt-3"><Notice tone="error">{friendlyError(setPermission.error)}</Notice></div>}
      </section>

      {isAdmin ? <InviteBox familyId={family.familyId} /> : <p className="mt-10 text-sm text-fog">Só o administrador gera convites.</p>}
    </div>
  )
}
