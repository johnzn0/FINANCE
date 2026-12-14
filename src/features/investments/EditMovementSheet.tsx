import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useWallets } from '@/features/wallets/hooks'
import { decFromApi, formatDecimal } from '@/lib/decimal'
import { friendlyError } from '@/lib/errors'
import { editMovementSchema, parseForm } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Investment, InvestmentMovement } from '@/types/domain'
import { useDeleteMovement, useUpdateMovement } from './hooks'
import { isIncomeKind, isPositionKind, movementLabel } from './labels'

function Form({ investment: inv, movement: m, onClose }: { investment: Investment; movement: InvestmentMovement; onClose: () => void }) {
  const wallets = useWallets()
  const update = useUpdateMovement()
  const remove = useDeleteMovement()
  const toast = useToast()
  const { errors, setErrors, clear } = useFieldErrors()
  const [amount, setAmount] = useState(m.amountCents)
  const [fees, setFees] = useState(m.feesCents)
  const [tax, setTax] = useState(m.taxWithheldCents)
  const [confirming, setConfirming] = useState(false)

  const byQuantity = inv.valuationMode === 'unit_price'
  const canEdit = inv.accessLevel >= 2
  const walletName = wallets.data?.find((w) => w.id === m.walletId)?.name
  const error = update.error ?? remove.error

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = parseForm(editMovementSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    const d = parsed.data
    update.mutate(
      {
        id: m.id, occurredOn: d.occurred_on, amountCents: d.amount_cents,
        quantity: isPositionKind(m.kind) && byQuantity ? d.quantity : null,
        feesCents: isPositionKind(m.kind) ? d.fees_cents : 0, taxWithheldCents: isIncomeKind(m.kind) ? d.tax_cents : 0, note: d.note,
      },
      { onSuccess: () => { toast('Movimento atualizado.'); onClose() } },
    )
  }

  if (!canEdit) {
    return <p className="text-fog">Você pode ver este movimento, mas não alterá-lo.</p>
  }

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <p className="text-sm text-fog">
        {movementLabel[m.kind]}
        {m.walletId && (walletName ? ` · lançado na carteira ${walletName}` : ' · lançado em uma carteira')}
      </p>
      {m.walletId && <p className="text-sm text-fog">Alterar ou excluir aqui atualiza também o lançamento na carteira.</p>}
      <TextField label="Data" name="occurred_on" type="date" defaultValue={m.occurredOn} min="2000-01-01" error={errors.occurred_on} />
      {isPositionKind(m.kind) && byQuantity && (
        <TextField label="Quantidade" name="quantity" inputMode="decimal" autoComplete="off" defaultValue={m.quantity ? formatDecimal(decFromApi(m.quantity)) : ''} error={errors.quantity} />
      )}
      <MoneyField label="Valor" value={amount} onChange={(c) => { setAmount(c); clear('amount_cents') }} error={errors.amount_cents} autoFocus />
      {isPositionKind(m.kind) && <MoneyField label="Taxas e corretagem (opcional)" name="fees_cents" value={fees} onChange={setFees} />}
      {isIncomeKind(m.kind) && <MoneyField label="IR retido (opcional)" name="tax_cents" value={tax} onChange={setTax} />}
      <TextField label="Observação (opcional)" name="note" defaultValue={m.note ?? ''} autoComplete="off" error={errors.note} />

      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
      <div className="flex justify-end"><Button type="submit" loading={update.isPending} className="w-full sm:w-auto">Salvar alterações</Button></div>

      <div className="border-t border-reef pt-5">
        {confirming ? (
          <div className="space-y-3">
            <Notice tone="error">Excluir este movimento recalcula a posição{m.walletId ? ' e remove o lançamento da carteira' : ''}.</Notice>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button>
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(m.id, { onSuccess: () => { toast('Movimento excluído.'); onClose() } })}>Excluir de vez</Button>
            </div>
          </div>
        ) : (
          <Button variant="danger" onClick={() => setConfirming(true)}>Excluir movimento</Button>
        )}
      </div>
    </form>
  )
}

export function EditMovementSheet({ investment, movement, onClose }: { investment: Investment; movement: InvestmentMovement | null; onClose: () => void }) {
  return (
    <Sheet open={movement !== null} onClose={onClose} title="Movimento">
      {movement && <Form key={movement.id} investment={investment} movement={movement} onClose={onClose} />}
    </Sheet>
  )
}
