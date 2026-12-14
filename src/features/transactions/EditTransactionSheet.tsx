import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useWallets } from '@/features/wallets/hooks'
import { friendlyError } from '@/lib/errors'
import { formatCents } from '@/lib/money'
import { editTransactionSchema, parseForm } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Transaction } from '@/types/domain'
import { useCategories, useDeleteTransaction, useUpdateTransaction } from './hooks'
import { isCardPayment, isInvestmentFlow, isTransfer, kindText } from './labels'

function EditForm({ transaction: t, onDone }: { transaction: Transaction; onDone: () => void }) {
  const wallets = useWallets()
  const categories = useCategories()
  const update = useUpdateTransaction()
  const remove = useDeleteTransaction()
  const toast = useToast()
  const [cents, setCents] = useState(t.amountCents)
  const { errors, setErrors, clear } = useFieldErrors()
  const [confirming, setConfirming] = useState(false)

  const wallet = wallets.data?.find((w) => w.id === t.walletId)
  const transfer = isTransfer(t)
  const investment = isInvestmentFlow(t)
  const cardPayment = isCardPayment(t)
  const canWrite = wallet?.canWrite ?? false
  const error = update.error ?? remove.error

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = parseForm(editTransactionSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    const d = parsed.data
    update.mutate(
      { id: t.id, amountCents: d.amount_cents, description: d.description, occurredOn: d.occurred_on, categoryId: d.category_id, note: d.note },
      { onSuccess: () => { toast('Lançamento atualizado.'); onDone() } },
    )
  }

  function onDelete() {
    remove.mutate(t.id, { onSuccess: () => { toast('Lançamento excluído.'); onDone() } })
  }

  const deleteBox = canWrite && !investment && !cardPayment && (
    <div className="border-t border-reef pt-5">
      {confirming ? (
        <div className="space-y-3">
          <Notice tone="error">
            {transfer ? 'Excluir esta transferência remove as duas pontas.' : 'Excluir este lançamento?'} O saldo da carteira será recalculado.
          </Notice>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button>
            <Button variant="danger" loading={remove.isPending} onClick={onDelete}>Excluir de vez</Button>
          </div>
        </div>
      ) : (
        <Button variant="danger" onClick={() => setConfirming(true)}>Excluir {transfer ? 'transferência' : 'lançamento'}</Button>
      )}
    </div>
  )

  if (transfer || investment || cardPayment || !canWrite) {
    return (
      <div className="space-y-5">
        <dl className="space-y-3 text-sm">
          <div><dt className="text-fog">{kindText[t.kind]}</dt><dd className="font-display text-3xl font-medium tabular-nums">{formatCents(t.amountCents)}</dd></div>
          <div><dt className="text-fog">Descrição</dt><dd>{t.description}</dd></div>
          <div><dt className="text-fog">Carteira</dt><dd>{wallet?.name ?? '—'}</dd></div>
          <div><dt className="text-fog">Data</dt><dd>{t.occurredOn.split('-').reverse().join('/')}</dd></div>
          {t.note && <div><dt className="text-fog">Observação</dt><dd>{t.note}</dd></div>}
        </dl>
        <p className="text-sm text-fog">{cardPayment ? 'Este lançamento é o pagamento de uma fatura de cartão. Para corrigir, estorne o pagamento na tela da fatura (Cartões).' : investment ? 'Este lançamento veio de um movimento de investimento. Para corrigir ou excluir, altere o movimento no investimento.' : transfer ? 'Transferências não podem ser editadas. Para corrigir, exclua e crie de novo.' : 'Você pode ver este lançamento, mas não alterá-lo.'}</p>
        {error && <Notice tone="error">{friendlyError(error)}</Notice>}
        {deleteBox}
      </div>
    )
  }

  const catKind = t.kind === 'income' ? 'income' : 'expense'
  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <p className="text-sm text-fog">{kindText[t.kind]} em {wallet?.name}</p>
      <MoneyField label="Valor" value={cents} onChange={(c) => { setCents(c); clear('amount_cents') }} error={errors.amount_cents} autoFocus />
      <TextField label="Descrição" name="description" defaultValue={t.description} autoComplete="off" error={errors.description} />
      <SelectField label="Categoria" name="category_id" defaultValue={t.categoryId ?? ''} error={errors.category_id}>
        <option value="">Sem categoria</option>
        {(categories.data ?? []).filter((c) => c.kind === catKind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </SelectField>
      <TextField label="Data" name="occurred_on" type="date" defaultValue={t.occurredOn} min="2000-01-01" error={errors.occurred_on} />
      <TextField label="Observação (opcional)" name="note" defaultValue={t.note ?? ''} autoComplete="off" error={errors.note} />
      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
      <div className="flex justify-end"><Button type="submit" loading={update.isPending} className="w-full sm:w-auto">Salvar alterações</Button></div>
      {deleteBox}
    </form>
  )
}

export function EditTransactionSheet({ transaction, onClose }: { transaction: Transaction | null; onClose: () => void }) {
  return (
    <Sheet open={transaction !== null} onClose={onClose} title="Lançamento">
      {transaction && <EditForm key={transaction.id} transaction={transaction} onDone={onClose} />}
    </Sheet>
  )
}
