import { useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { controlClass } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useAuth } from '@/features/auth/AuthContext'
import { useFamily, useFamilyMembers } from '@/features/families/hooks'
import { cn } from '@/lib/cn'
import { friendlyError } from '@/lib/errors'
import type { Card, CardPermission } from '@/types/domain'
import { useCardMembers, useRemoveCardMember, useSetCardMember } from './hooks'
import { permissionLabel } from './labels'

const small = cn(controlClass, 'min-h-10 w-auto py-1.5 text-sm')
const permissions: CardPermission[] = ['view', 'edit', 'manage']

function Body({ card }: { card: Card }) {
  const family = useFamily()
  const { user } = useAuth()
  const people = useFamilyMembers(family.familyId)
  const members = useCardMembers(card.id, true)
  const set = useSetCardMember(card.id)
  const remove = useRemoveCardMember(card.id)
  const personId = useId()
  const permId = useId()
  const [newUser, setNewUser] = useState('')
  const [newPerm, setNewPerm] = useState<CardPermission>('view')
  const error = set.error ?? remove.error

  const nameOf = (id: string) => people.data?.find((p) => p.userId === id)?.displayName ?? 'Integrante'
  const inList = new Set((members.data ?? []).map((m) => m.userId))
  const candidates = (people.data ?? []).filter((p) => !inList.has(p.userId))

  return (
    <div className="space-y-5">
      <p className="text-sm text-fog">
        Quem participa deste cartão e o que cada pessoa pode fazer. O administrador do núcleo só entra se for adicionado aqui.
        Para pagar a fatura, a pessoa também precisa poder lançar na carteira escolhida.
      </p>
      {members.isPending && <p className="text-fog">Carregando…</p>}
      <ul className="divide-y divide-reef/70 overflow-hidden rounded-row border border-reef">
        {(members.data ?? []).map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1 truncate font-medium">{nameOf(m.userId)}{m.userId === user?.id && <span className="font-normal text-fog"> (você)</span>}</span>
            <select aria-label={`Permissão de ${nameOf(m.userId)}`} className={small} value={m.permission} onChange={(e) => set.mutate({ userId: m.userId, permission: e.target.value as CardPermission })}>
              {permissions.map((p) => <option key={p} value={p}>{permissionLabel[p]}</option>)}
            </select>
            <Button variant="ghost" className="min-h-10 px-3 text-sm" aria-label={`Remover ${nameOf(m.userId)}`} loading={remove.isPending && remove.variables === m.userId} onClick={() => remove.mutate(m.userId)}>
              Remover
            </Button>
          </li>
        ))}
      </ul>
      {candidates.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 basis-40">
            <label htmlFor={personId} className="block text-sm font-medium">Adicionar pessoa</label>
            <select id={personId} className={cn(controlClass, 'mt-1.5')} value={newUser} onChange={(e) => setNewUser(e.target.value)}>
              <option value="">Escolha…</option>
              {candidates.map((p) => <option key={p.userId} value={p.userId}>{p.displayName}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={permId} className="block text-sm font-medium">Permissão</label>
            <select id={permId} className={cn(controlClass, 'mt-1.5')} value={newPerm} onChange={(e) => setNewPerm(e.target.value as CardPermission)}>
              {permissions.map((p) => <option key={p} value={p}>{permissionLabel[p]}</option>)}
            </select>
          </div>
          <Button variant="secondary" disabled={!newUser} loading={set.isPending} onClick={() => set.mutate({ userId: newUser, permission: newPerm }, { onSuccess: () => setNewUser('') })}>
            Adicionar
          </Button>
        </div>
      )}
      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
    </div>
  )
}

export function CardParticipantsSheet({ card, open, onClose }: { card: Card; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Participantes">
      <Body card={card} />
    </Sheet>
  )
}
