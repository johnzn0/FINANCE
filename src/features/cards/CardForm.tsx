import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useFamily } from '@/features/families/hooks'
import { useWallets } from '@/features/wallets/hooks'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { cardSchema, parseForm } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Card, WalletVisibility } from '@/types/domain'
import { useCreateCard, useUpdateCard } from './hooks'

const days = Array.from({ length: 31 }, (_, i) => i + 1)

function Form({ card, onClose }: { card?: Card | undefined; onClose: () => void }) {
  const editing = card !== undefined
  const family = useFamily()
  const wallets = useWallets()
  const create = useCreateCard()
  const update = useUpdateCard()
  const toast = useToast()
  const navigate = useNavigate()
  const requestId = useRef(newRequestId())
  const { errors, setErrors, clear } = useFieldErrors()
  const [visibility, setVisibility] = useState<WalletVisibility>(card?.visibility ?? 'private')
  const [limit, setLimit] = useState(card?.limitCents ?? 0)

  const canShare = family.role === 'admin' || family.canCreateSharedWallets
  // o vale-alimentação nunca paga fatura; só carteiras em que a pessoa pode lançar
  const usable = useMemo(() => (wallets.data ?? []).filter((w) => w.canWrite && w.kind !== 'meal_voucher'), [wallets.data])
  // Uma única conta bancária (ou uma única opção) já vem escolhida; com mais de uma, a pessoa decide.
  const banks = usable.filter((w) => w.kind === 'bank_account')
  const suggested = card?.defaultWalletId ?? (banks.length === 1 ? banks[0]!.id : usable.length === 1 ? usable[0]!.id : '')
  const [picked, setPicked] = useState<string | null>(null)
  const walletId = picked ?? suggested
  // Cartão compartilhado pode estar ligado a uma conta que esta pessoa não vê: mantém a opção para não apagar o vínculo.
  const linkedElsewhere = card?.defaultWalletId && !usable.some((w) => w.id === card.defaultWalletId) ? card.defaultWalletId : null
  const error = create.error ?? update.error

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    create.reset()
    update.reset()
    const parsed = parseForm(cardSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    const d = parsed.data
    if (!d.default_wallet_id && usable.length > 0) return setErrors({ default_wallet_id: 'Escolha a conta que paga a fatura.' })
    setErrors({})
    const input = { name: d.name, label: d.label, closingDay: d.closing_day, dueDay: d.due_day, limitCents: d.limit_cents, defaultWalletId: d.default_wallet_id }
    if (editing) {
      update.mutate({ ...input, id: card.id }, { onSuccess: () => { toast('Cartão atualizado.'); onClose() } })
      return
    }
    create.mutate(
      { ...input, visibility, requestId: requestId.current },
      { onSuccess: (id) => { toast('Cartão cadastrado.'); onClose(); void navigate(`/cartoes/${id}`) } },
    )
  }

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <TextField label="Nome" name="name" autoComplete="off" defaultValue={card?.name ?? ''} placeholder="Ex.: Nubank, Cartão da casa" error={errors.name} />
      <TextField label="Bandeira ou apelido (opcional)" name="label" autoComplete="off" defaultValue={card?.label ?? ''} placeholder="Ex.: Visa final 1234" error={errors.label} />
      <div className="grid grid-cols-2 gap-4">
        <SelectField label="Dia do fechamento" name="closing_day" defaultValue={String(card?.closingDay ?? 25)} error={errors.closing_day}>
          {days.map((d) => <option key={d} value={d}>{d}</option>)}
        </SelectField>
        <SelectField label="Dia do vencimento" name="due_day" defaultValue={String(card?.dueDay ?? 5)} error={errors.due_day}>
          {days.map((d) => <option key={d} value={d}>{d}</option>)}
        </SelectField>
      </div>
      <p className="-mt-2 text-sm text-fog">
        Compras feitas a partir do dia do fechamento vão para a fatura seguinte. Dias que o mês não tem viram o último dia do mês.
        {editing && ' Novos dias valem para compras novas e para faturas ainda abertas sem pagamento.'}
      </p>
      <MoneyField label="Limite (opcional)" name="limit_cents" value={limit} onChange={setLimit} error={errors.limit_cents} hint="Deixe em zero para não controlar limite. Compra acima do limite é registrada, com aviso." />
      <SelectField
        label="Conta que paga a fatura" name="default_wallet_id" value={walletId} onChange={(e) => setPicked(e.target.value)} error={errors.default_wallet_id}
        hint={usable.length === 0 && !linkedElsewhere ? 'Você ainda não tem uma conta que possa pagar fatura (o vale-alimentação não paga). Crie uma em Carteiras e volte aqui.' : 'As compras aparecem no histórico desta conta. O saldo só muda quando você paga a fatura.'}
      >
        <option value="">{usable.length === 0 ? 'Nenhuma conta disponível' : 'Escolha a conta'}</option>
        {linkedElsewhere && <option value={linkedElsewhere}>{wallets.data?.find((w) => w.id === linkedElsewhere)?.name ?? 'Conta atual (você não tem acesso)'}</option>}
        {usable.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </SelectField>
      {!editing && (
        <SelectField
          label="Quem enxerga" name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as WalletVisibility)}
          hint={visibility === 'private' ? 'Só você. O administrador do núcleo não vê.' : 'Depois você escolhe quem participa e com qual permissão.'}
        >
          <option value="private">Só eu</option>
          <option value="shared" disabled={!canShare}>Compartilhado{canShare ? '' : ' (peça permissão ao administrador)'}</option>
        </SelectField>
      )}

      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={create.isPending || update.isPending}>{editing ? 'Salvar' : 'Cadastrar'}</Button>
      </div>
    </form>
  )
}

export function CardForm({ open, onClose, card }: { open: boolean; onClose: () => void; card?: Card | undefined }) {
  return (
    <Sheet open={open} onClose={onClose} title={card ? 'Editar cartão' : 'Novo cartão'}>
      <Form card={card} onClose={onClose} />
    </Sheet>
  )
}
