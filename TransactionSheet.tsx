import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useWallets } from '@/features/wallets/hooks'
import { kindLabel } from '@/features/wallets/labels'
import { cn } from '@/lib/cn'
import { todayISO } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { formatCents } from '@/lib/money'
import { readLastWallet, saveLastWallet } from '@/lib/prefs'
import { parseForm, transactionSchema, transferSchema } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import { useCategories, useCreateTransaction, useCreateTransfer } from './hooks'
import type { TransactionMode } from './sheetContext'

const modes: Array<{ id: TransactionMode; label: string }> = [
  { id: 'expense', label: 'Despesa' },
  { id: 'income', label: 'Receita' },
  { id: 'transfer', label: 'Transferência' },
]

const doneText: Record<TransactionMode, string> = { expense: 'Despesa', income: 'Receita', transfer: 'Transferência' }

function Form({ initialMode, onDone }: { initialMode: TransactionMode; onDone: () => void }) {
  const wallets = useWallets()
  const categories = useCategories()
  const toast = useToast()
  const createTx = useCreateTransaction()
  const createTransfer = useCreateTransfer()
  const requestId = useRef(newRequestId()) // estável em reenvios: o banco ignora o pedido repetido

  const [mode, setMode] = useState<TransactionMode>(initialMode)
  const [cents, setCents] = useState(0)
  const { errors, setErrors, clear } = useFieldErrors()

  const writable = useMemo(() => (wallets.data ?? []).filter((w) => w.canWrite), [wallets.data])
  const transferable = useMemo(() => writable.filter((w) => w.kind !== 'meal_voucher'), [writable])
  const canTransfer = transferable.length >= 2
  const defaultWallet = useMemo(() => {
    const last = readLastWallet()
    return writable.find((w) => w.id === last) ?? writable.find((w) => w.kind === 'bank_account') ?? writable[0]
  }, [writable])

  const pending = createTx.isPending || createTransfer.isPending
  const error = createTx.error ?? createTransfer.error

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    createTx.reset()
    createTransfer.reset()

    if (mode === 'transfer') {
      const parsed = parseForm(transferSchema, form)
      if (!parsed.ok) return setErrors(parsed.errors)
      setErrors({})
      const d = parsed.data
      createTransfer.mutate(
        { fromWalletId: d.from_wallet_id, toWalletId: d.to_wallet_id, amountCents: d.amount_cents, occurredOn: d.occurred_on, note: d.note, requestId: requestId.current },
        { onSuccess: () => { toast(`Transferência de ${formatCents(d.amount_cents)} registrada.`); onDone() } },
      )
      return
    }

    const parsed = parseForm(transactionSchema, form)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    const d = parsed.data
    createTx.mutate(
      { walletId: d.wallet_id, kind: d.kind, amountCents: d.amount_cents, description: d.description, occurredOn: d.occurred_on, categoryId: d.category_id, note: d.note, requestId: requestId.current },
      {
        onSuccess: () => {
          saveLastWallet(d.wallet_id)
          toast(`${doneText[mode]} de ${formatCents(d.amount_cents)} registrada.`)
          onDone()
        },
      },
    )
  }

  if (wallets.isPending) return <p className="text-fog">Carregando…</p>
  if (writable.length === 0) return <Notice tone="error">Você não tem nenhuma carteira para lançar. Crie uma em Carteiras.</Notice>

  const catKind = mode === 'income' ? 'income' : 'expense'

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <div role="radiogroup" aria-label="Tipo de lançamento" className="grid grid-cols-[1fr_1fr_1.35fr] gap-1 rounded-field bg-abyss p-1">
        {modes.map((m) => {
          const disabled = m.id === 'transfer' && !canTransfer
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              disabled={disabled}
              onClick={() => { setMode(m.id); setErrors({}) }}
              className={cn(
                'min-h-10 rounded-[0.6rem] text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                mode === m.id ? 'bg-tide text-foam' : 'text-fog hover:text-foam',
              )}
            >
              {m.label}
            </button>
          )
        })}
      </div>
      {!canTransfer && <p className="-mt-2 text-sm text-fog">Transferir exige duas carteiras suas; o vale-alimentação não entra.</p>}

      <MoneyField label="Valor" value={cents} onChange={(c) => { setCents(c); clear('amount_cents') }} error={errors.amount_cents} autoFocus />

      {mode === 'transfer' ? (
        <>
          <SelectField label="De" name="from_wallet_id" defaultValue={transferable.find((w) => w.id === defaultWallet?.id)?.id ?? transferable[0]?.id} error={errors.from_wallet_id}>
            {transferable.map((w) => <option key={w.id} value={w.id}>{w.name} · {formatCents(w.balanceCents)}</option>)}
          </SelectField>
          <SelectField label="Para" name="to_wallet_id" defaultValue={transferable.find((w) => w.id !== defaultWallet?.id)?.id ?? transferable[1]?.id} error={errors.to_wallet_id}>
            {transferable.map((w) => <option key={w.id} value={w.id}>{w.name} · {formatCents(w.balanceCents)}</option>)}
          </SelectField>
        </>
      ) : (
        <>
          <input type="hidden" name="kind" value={mode} />
          <TextField label="Descrição" name="description" autoComplete="off" placeholder={mode === 'income' ? 'Ex.: salário' : 'Ex.: almoço'} error={errors.description} />
          <SelectField label="Carteira" name="wallet_id" defaultValue={defaultWallet?.id} error={errors.wallet_id}>
            {writable.map((w) => <option key={w.id} value={w.id}>{w.name} ({kindLabel[w.kind]})</option>)}
          </SelectField>
          <SelectField key={catKind} label="Categoria" name="category_id" defaultValue="" error={errors.category_id}>
            <option value="">Sem categoria</option>
            {(categories.data ?? []).filter((c) => c.kind === catKind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
        </>
      )}

      <TextField label="Data" name="occurred_on" type="date" defaultValue={todayISO()} min="2000-01-01" error={errors.occurred_on} />
      <TextField label="Observação (opcional)" name="note" autoComplete="off" error={errors.note} />

      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
      <div className="flex justify-end">
        <Button type="submit" loading={pending} className="w-full sm:w-auto">
          Registrar {doneText[mode].toLowerCase()}
        </Button>
      </div>
    </form>
  )
}

export function TransactionSheet({ open, mode, onClose }: { open: boolean; mode: TransactionMode; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Novo lançamento">
      <Form key={mode} initialMode={mode} onDone={onClose} />
    </Sheet>
  )
}
