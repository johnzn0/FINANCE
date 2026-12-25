import { CalendarDays, NotebookPen } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { LoadError } from '@/components/ui/LoadError'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Segmented } from '@/components/ui/Segmented'
import { Sheet, SheetFooter } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useCards, useCreatePurchase, useDebounced, usePurchasePreview } from '@/features/cards/hooks'
import { canWrite } from '@/features/cards/labels'
import { useWallets } from '@/features/wallets/hooks'
import { addDays, formatDateBR, formatDateShort, monthLabel, todayISO } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { formatCents } from '@/lib/money'
import { readLastWallet, saveLastWallet } from '@/lib/prefs'
import { cardPurchaseSchema, parseForm, transactionSchema, transferSchema } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import { CategoryPicker } from './CategoryPicker'
import { useCreateTransaction, useCreateTransfer } from './hooks'
import { PayWith, paySources } from './PayWith'
import type { TransactionMode } from './sheetContext'

const doneText: Record<TransactionMode, string> = { expense: 'Despesa', income: 'Receita', transfer: 'Transferência' }

function dateText(iso: string, today: string): string {
  if (!iso) return 'Escolher'
  return iso === today ? 'Hoje' : iso === addDays(today, -1) ? 'Ontem' : formatDateShort(iso, today)
}

/** Em qual fatura a compra entra, calculado pelo banco (a mesma regra que vale ao gravar). */
function InvoiceHint({ cardId, cents, count, purchasedOn }: { cardId: string; cents: number; count: number; purchasedOn: string }) {
  // valores simples, e não o objeto: um objeto novo a cada desenho reiniciaria a espera para sempre
  const total = useDebounced(Math.max(cents, count))
  const valid = total >= count && count >= 1 && count <= 60 && /^\d{4}-\d{2}-\d{2}$/.test(purchasedOn) && purchasedOn >= '2000-01-01'
  const input = valid ? { cardId, purchasedOn, totalCents: total, installmentsCount: count, firstInvoiceMonth: null, kind: 'purchase' as const } : null
  const preview = usePurchasePreview(input)
  if (preview.isError) return <Notice tone="error">{friendlyError(preview.error)}</Notice>
  const first = input && preview.data?.[0]
  const last = preview.data?.at(-1)
  return (
    <p aria-live="polite" className="min-h-10 text-sm text-fog">
      {!first || !last
        ? 'Calculando a fatura…'
        : first === last
          ? `Entra na fatura de ${monthLabel(first.month)}, que vence em ${formatDateBR(first.dueOn)}. A conta só muda quando você pagar a fatura.`
          : `${preview.data!.length} parcelas, de ${monthLabel(first.month)} a ${monthLabel(last.month)}. A conta só muda quando você pagar cada fatura.`}
    </p>
  )
}

function Form({ initialMode, onDone }: { initialMode: TransactionMode; onDone: () => void }) {
  const wallets = useWallets()
  const cards = useCards()
  const toast = useToast()
  const createTx = useCreateTransaction()
  const createTransfer = useCreateTransfer()
  const createPurchase = useCreatePurchase()
  const requestId = useRef(newRequestId()) // estável em reenvios: o banco ignora o pedido repetido
  const formRef = useRef<HTMLFormElement>(null)
  const today = todayISO()

  const [mode, setMode] = useState<TransactionMode>(initialMode)
  const [cents, setCents] = useState(0)
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [categoryId, setCategoryId] = useState('')
  const [countText, setCountText] = useState('1')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [showDate, setShowDate] = useState(false)
  const [showNote, setShowNote] = useState(false)
  const [lastId] = useState(readLastWallet)
  const { errors, setErrors, clear } = useFieldErrors()

  const writable = useMemo(() => (wallets.data ?? []).filter((w) => w.canWrite), [wallets.data])
  const transferable = useMemo(() => writable.filter((w) => w.kind !== 'meal_voucher'), [writable])
  const canTransfer = transferable.length >= 2
  // Cartão só paga despesa; estorno, primeira fatura e demais ajustes continuam na tela do cartão.
  const usableCards = useMemo(() => (mode === 'expense' ? (cards.data ?? []).filter((c) => !c.archived && canWrite(c)) : []), [cards.data, mode])

  const suggestedId = useMemo(() => {
    const known = [...writable, ...usableCards].find((s) => s.id === lastId)
    return (known ?? writable.find((w) => w.kind === 'bank_account') ?? writable[0])?.id
  }, [writable, usableCards, lastId])
  const transferFrom = transferable.find((w) => w.id === suggestedId) ?? transferable[0]
  const sources = useMemo(() => paySources(writable, usableCards, suggestedId), [writable, usableCards, suggestedId])
  const source = sources.find((s) => s.id === pickedId) ?? sources[0]
  const onCard = source?.type === 'card' && mode === 'expense'

  const pending = createTx.isPending || createTransfer.isPending || createPurchase.isPending
  const error = createTx.error ?? createTransfer.error ?? createPurchase.error

  /** Mostra os erros e leva o foco ao primeiro campo errado, que pode estar fora da parte visível. */
  function reject(found: FieldErrors) {
    flushSync(() => {
      setErrors(found)
      if (found.occurred_on ?? found.purchased_on) setShowDate(true)
      if (found.note) setShowNote(true)
    })
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }

  function done(text: string) {
    toast(text)
    onDone()
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    createTx.reset()
    createTransfer.reset()
    createPurchase.reset()

    if (mode === 'transfer') {
      const parsed = parseForm(transferSchema, form)
      if (!parsed.ok) return reject(parsed.errors)
      setErrors({})
      const d = parsed.data
      createTransfer.mutate(
        { fromWalletId: d.from_wallet_id, toWalletId: d.to_wallet_id, amountCents: d.amount_cents, occurredOn: d.occurred_on, note: d.note, requestId: requestId.current },
        { onSuccess: () => done(`Transferência de ${formatCents(d.amount_cents)} registrada.`) },
      )
      return
    }

    if (onCard) {
      const parsed = parseForm(cardPurchaseSchema, form)
      if (!parsed.ok) return reject(parsed.errors)
      const d = parsed.data
      if (d.purchased_on > today) return reject({ purchased_on: 'A data da compra não pode ser futura.' })
      setErrors({})
      createPurchase.mutate(
        {
          cardId: source.id, kind: 'purchase', description: d.description, purchasedOn: d.purchased_on, totalCents: d.amount_cents,
          installmentsCount: d.installments_count, categoryId: d.category_id, firstInvoiceMonth: null, note: d.note, requestId: requestId.current,
        },
        {
          onSuccess: () => {
            saveLastWallet(source.id)
            done(`Compra de ${formatCents(d.amount_cents)}${d.installments_count > 1 ? ` em ${d.installments_count}×` : ''} registrada.`)
          },
        },
      )
      return
    }

    const parsed = parseForm(transactionSchema, form)
    if (!parsed.ok) return reject(parsed.errors)
    setErrors({})
    const d = parsed.data
    createTx.mutate(
      { walletId: d.wallet_id, kind: d.kind, amountCents: d.amount_cents, description: d.description, occurredOn: d.occurred_on, categoryId: d.category_id, note: d.note, requestId: requestId.current },
      {
        onSuccess: () => {
          saveLastWallet(d.wallet_id)
          done(`${doneText[mode]} de ${formatCents(d.amount_cents)} registrada.`)
        },
      },
    )
  }

  if (wallets.isPending) return <p className="text-fog">Carregando…</p>
  if (!wallets.data) return <LoadError queries={[wallets]} />
  if (writable.length === 0) return <Notice tone="error">Você não tem nenhuma carteira para lançar. Crie uma em Carteiras.</Notice>

  const dateName = onCard ? 'purchased_on' : 'occurred_on'

  return (
    <form ref={formRef} onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-2.5 sm:space-y-4">
      <Segmented
        label="Tipo de lançamento"
        name="mode"
        className="grid-cols-[1fr_1fr_1.35fr]"
        value={mode}
        onChange={(m) => { setMode(m); setCategoryId(''); setErrors({}) }}
        options={[
          { value: 'expense', label: 'Despesa' },
          { value: 'income', label: 'Receita' },
          { value: 'transfer', label: 'Transferência', disabled: !canTransfer },
        ]}
      />
      {!canTransfer && <p className="text-sm text-fog">Transferir exige duas carteiras suas; o vale-alimentação não entra.</p>}

      <MoneyField inline label="Valor" value={cents} onChange={(c) => { setCents(c); clear('amount_cents') }} error={errors.amount_cents} autoFocus />

      {mode === 'transfer' ? (
        <>
          <SelectField label="De" name="from_wallet_id" defaultValue={transferFrom?.id} error={errors.from_wallet_id}>
            {transferable.map((w) => <option key={w.id} value={w.id}>{w.name} · {formatCents(w.balanceCents)}</option>)}
          </SelectField>
          <SelectField label="Para" name="to_wallet_id" defaultValue={transferable.find((w) => w !== transferFrom)?.id} error={errors.to_wallet_id}>
            {transferable.map((w) => <option key={w.id} value={w.id}>{w.name} · {formatCents(w.balanceCents)}</option>)}
          </SelectField>
        </>
      ) : (
        <>
          <TextField inline label="Descrição" name="description" autoComplete="off" placeholder={mode === 'income' ? 'Ex.: salário' : 'Ex.: almoço'} error={errors.description} />
          <PayWith label={mode === 'income' ? 'Recebido em' : 'Pago com'} sources={sources} value={source?.id} onChange={(s) => { setPickedId(s.id); setErrors({}) }} />
          {mode === 'expense' && <LoadError queries={[cards]} />}
          {onCard ? (
            <>
              <input type="hidden" name="kind" value="purchase" />
              <input type="hidden" name="first_invoice_month" value="" />
              <TextField
                inline label="Parcelas" name="installments_count" type="number" inputMode="numeric" min={1} max={60} value={countText}
                onChange={(e) => setCountText(e.target.value.replace(/\D/g, '').slice(0, 2))} onFocus={(e) => e.currentTarget.select()} error={errors.installments_count}
              />
              <InvoiceHint cardId={source.id} cents={cents} count={Number(countText) || 1} purchasedOn={date} />
            </>
          ) : (
            <>
              <input type="hidden" name="kind" value={mode} />
              <input type="hidden" name="wallet_id" value={source?.id ?? ''} />
            </>
          )}
          <CategoryPicker kind={mode} value={categoryId} onChange={(id) => { setCategoryId(id); clear('category_id') }} error={errors.category_id} />
        </>
      )}

      {/* recolhidos, os valores continuam no formulário */}
      {showDate ? (
        <TextField inline autoFocus label="Data" name={dateName} type="date" min="2000-01-01" max={onCard ? today : undefined} value={date} onChange={(e) => setDate(e.target.value)} error={errors[dateName]} />
      ) : (
        <input type="hidden" name={dateName} value={date} />
      )}
      {showNote ? (
        <TextField autoFocus label="Observação (opcional)" name="note" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} error={errors.note} />
      ) : (
        <input type="hidden" name="note" value={note} />
      )}

      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
      <SheetFooter className="flex flex-wrap gap-2">
        <Button variant="secondary" className="px-3!" aria-expanded={showDate} aria-label={`Data: ${dateText(date, today)}`} onClick={() => setShowDate((v) => !v)}>
          <CalendarDays className="size-4" aria-hidden />
          {dateText(date, today)}
        </Button>
        <Button variant="secondary" className="px-3!" aria-expanded={showNote} onClick={() => setShowNote((v) => !v)}>
          <NotebookPen className="size-4" aria-hidden />
          Nota
        </Button>
        <Button type="submit" loading={pending} className="flex-1 basis-40 px-3!">
          Registrar {onCard ? 'compra' : doneText[mode].toLowerCase()}
        </Button>
      </SheetFooter>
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
