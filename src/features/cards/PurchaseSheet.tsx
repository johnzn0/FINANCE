import { useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet, SheetFooter } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { CategoryOptions } from '@/features/categories/CategoryOptions'
import { useCategories } from '@/features/transactions/hooks'
import { addMonths, formatDateBR, monthLabel, todayISO } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { formatCents } from '@/lib/money'
import { cardPurchaseSchema, parseForm } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Card, CardPurchase, CardPurchaseKind } from '@/types/domain'
import {
  useCancelPurchaseRemaining, useCardInvoices, useCreatePurchase, useDebounced, useDeletePurchase, usePurchase,
  usePurchaseEntries, usePurchasePreview, useUpdatePurchase,
} from './hooks'

const isoOk = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= '2000-01-01'

function Preview({ card, kind, totalCents, count, purchasedOn, firstMonth }: {
  card: Card; kind: CardPurchaseKind; totalCents: number; count: number; purchasedOn: string; firstMonth: string
}) {
  const input = useDebounced(
    totalCents >= Math.max(count, 1) && count >= 1 && count <= 60 && isoOk(purchasedOn)
      ? { cardId: card.id, purchasedOn, totalCents, installmentsCount: kind === 'refund' ? 1 : count, firstInvoiceMonth: firstMonth || null, kind }
      : null,
  )
  const preview = usePurchasePreview(input)
  const headingId = useId()

  if (!input) return <p className="text-sm text-fog">Preencha valor, parcelas e data para ver em quais faturas cada parcela cai.</p>
  if (preview.isError) return <Notice tone="error">{friendlyError(preview.error)}</Notice>
  if (!preview.data) return <p className="text-sm text-fog">Calculando parcelas…</p>
  return (
    <div aria-live="polite">
      <h3 id={headingId} className="text-sm font-medium">{kind === 'refund' ? 'Onde o estorno entra' : 'Parcelas e faturas'}</h3>
      {/* rola quando há muitas parcelas: focável para quem navega pelo teclado */}
      <ol tabIndex={0} aria-labelledby={headingId} className="mt-2 max-h-56 divide-y divide-reef/70 overflow-y-auto rounded-row border border-reef text-sm">
        {preview.data.map((p) => (
          <li key={p.number} className="flex items-center justify-between gap-3 px-3 py-2">
            <span>
              {kind === 'refund' ? 'Estorno' : preview.data.length === 1 ? 'À vista' : `${p.number}/${preview.data.length}`}
              <span className="text-fog"> · fatura de {monthLabel(p.month)} · vence {formatDateBR(p.dueOn)}</span>
            </span>
            <span className="font-medium tabular-nums">{kind === 'refund' ? '−' : ''}{formatCents(p.amountCents)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-fog">
        {kind === 'refund'
          ? 'O estorno reduz a fatura e a despesa da categoria nesse mês.'
          : 'Cada parcela conta como despesa no mês da sua fatura. Nenhum saldo de carteira muda agora; só quando você pagar a fatura.'}
      </p>
    </div>
  )
}

function Form({ card, purchase, locked, onClose }: { card: Card; purchase?: CardPurchase | undefined; locked: boolean; onClose: () => void }) {
  const editing = purchase !== undefined
  const categories = useCategories()
  const create = useCreatePurchase()
  const update = useUpdatePurchase()
  const remove = useDeletePurchase()
  const cancel = useCancelPurchaseRemaining()
  const toast = useToast()
  const requestId = useRef(newRequestId())
  const { errors, setErrors, clear } = useFieldErrors()

  const [kind, setKind] = useState<CardPurchaseKind>(purchase?.kind ?? 'purchase')
  const [totalCents, setTotalCents] = useState(purchase?.totalCents ?? 0)
  const [countText, setCountText] = useState(String(purchase?.installmentsCount ?? 1))
  const [purchasedOn, setPurchasedOn] = useState(purchase?.purchasedOn ?? todayISO())
  const [firstMonth, setFirstMonth] = useState(purchase?.firstInvoiceMonth ?? '')
  const [confirm, setConfirm] = useState<'delete' | 'cancel' | null>(null)
  const count = kind === 'refund' ? 1 : Number(countText) || 0
  const frozen = locked || Boolean(purchase?.canceled) // valor, data e parcelas não mudam mais

  // mês sugerido pelo banco para a data (mesma regra de fechamento), base das opções de 1ª fatura
  const suggestion = usePurchasePreview(
    isoOk(purchasedOn) ? { cardId: card.id, purchasedOn, totalCents: 1, installmentsCount: 1, firstInvoiceMonth: null, kind: 'purchase' } : null,
  )
  const suggested = suggestion.data?.[0]?.month
  const monthOptions = useMemo(() => {
    if (!suggested) return firstMonth ? [firstMonth] : []
    const opts = [-1, 0, 1, 2].map((d) => addMonths(suggested, d))
    return firstMonth && !opts.includes(firstMonth) ? [firstMonth, ...opts] : opts
  }, [suggested, firstMonth])

  const error = create.error ?? update.error ?? remove.error ?? cancel.error

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    create.reset()
    update.reset()
    const parsed = parseForm(cardPurchaseSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    const d = parsed.data
    const input = {
      description: d.description, purchasedOn: d.purchased_on, totalCents: d.amount_cents, installmentsCount: d.installments_count,
      categoryId: d.category_id, firstInvoiceMonth: d.first_invoice_month, note: d.note,
    }
    if (editing) {
      update.mutate({ ...input, id: purchase.id }, { onSuccess: () => { toast('Compra atualizada.'); onClose() } })
      return
    }
    create.mutate(
      { ...input, cardId: card.id, kind: d.kind, requestId: requestId.current },
      {
        onSuccess: () => {
          toast(d.kind === 'refund'
            ? `Estorno de ${formatCents(d.amount_cents)} registrado.`
            : d.installments_count > 1
              ? `Compra de ${formatCents(d.amount_cents)} em ${d.installments_count}× registrada.`
              : `Compra de ${formatCents(d.amount_cents)} registrada.`)
          onClose()
        },
      },
    )
  }

  const actions = (
    <>
      <Button variant="ghost" onClick={onClose}>Cancelar</Button>
      <Button type="submit" loading={create.isPending || update.isPending}>{editing ? 'Salvar' : 'Registrar'}</Button>
    </>
  )

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      {editing ? (
        <input type="hidden" name="kind" value={kind} />
      ) : (
        <SelectField label="Tipo" name="kind" value={kind} onChange={(e) => { setKind(e.target.value as CardPurchaseKind); setErrors({}) }} hint={kind === 'refund' ? 'Crédito na fatura (devolução, cashback): reduz a fatura e a despesa.' : undefined}>
          <option value="purchase">Compra</option>
          <option value="refund">Estorno ou crédito</option>
        </SelectField>
      )}
      <TextField label="Descrição" name="description" autoComplete="off" autoFocus={!editing} defaultValue={purchase?.description ?? ''} error={errors.description} />

      {frozen ? (
        <>
          <input type="hidden" name="amount_cents" value={purchase?.totalCents ?? totalCents} />
          <input type="hidden" name="installments_count" value={purchase?.installmentsCount ?? count} />
          <input type="hidden" name="purchased_on" value={purchase?.purchasedOn ?? purchasedOn} />
          <input type="hidden" name="first_invoice_month" value={purchase?.firstInvoiceMonth ?? firstMonth} />
          <Notice tone="error">
            {purchase?.canceled
              ? 'As parcelas restantes desta compra foram canceladas. Valor, data e parcelas não mudam mais.'
              : 'Esta compra tem parcela em fatura com pagamento: valor, data e parcelas ficaram travados. Para corrigir, estorne o pagamento na fatura ou lance um estorno.'}
          </Notice>
          <p className="text-sm text-fog">
            {formatCents(purchase?.totalCents ?? 0)} em {purchase?.installmentsCount}× · comprado em {formatDateBR(purchase?.purchasedOn ?? '')}
          </p>
        </>
      ) : (
        <>
          <MoneyField label={kind === 'refund' ? 'Valor do estorno' : 'Valor total da compra'} value={totalCents} onChange={(c) => { setTotalCents(c); clear('amount_cents') }} error={errors.amount_cents} />
          {kind === 'purchase' ? (
            <TextField
              label="Parcelas" name="installments_count" type="number" inputMode="numeric" min={1} max={60} value={countText}
              onChange={(e) => setCountText(e.target.value.replace(/\D/g, '').slice(0, 2))} error={errors.installments_count}
              hint={count > 1 && totalCents >= count ? `${count}× de cerca de ${formatCents(Math.floor(totalCents / count))} (os centavos que sobram vão na 1ª parcela).` : '1 = à vista.'}
            />
          ) : (
            <input type="hidden" name="installments_count" value="1" />
          )}
          <TextField
            label={kind === 'refund' ? 'Data do estorno' : 'Data da compra'} name="purchased_on" type="date" min="2000-01-01" max={todayISO()} value={purchasedOn}
            onChange={(e) => { setPurchasedOn(e.target.value); setFirstMonth('') }} error={errors.purchased_on}
          />
          <SelectField
            label="Primeira fatura" name="first_invoice_month" value={firstMonth} onChange={(e) => setFirstMonth(e.target.value)} error={errors.first_invoice_month}
            hint="Automático segue o dia de fechamento do cartão. Mude só se o banco lançou em outra fatura."
          >
            <option value="">{suggested ? `Automático (${monthLabel(suggested)})` : 'Automático'}</option>
            {monthOptions.filter((m) => m !== suggested || firstMonth === m).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </SelectField>
        </>
      )}

      <SelectField label="Categoria" name="category_id" defaultValue={purchase?.categoryId ?? ''} error={errors.category_id} hint="A despesa aparece nesta categoria no mês de cada fatura.">
        <CategoryOptions categories={categories.data ?? []} kind="expense" currentId={purchase?.categoryId} />
      </SelectField>
      <TextField label="Observação (opcional)" name="note" autoComplete="off" defaultValue={purchase?.note ?? ''} error={errors.note} />

      {!frozen && <Preview card={card} kind={kind} totalCents={totalCents} count={count} purchasedOn={purchasedOn} firstMonth={firstMonth} />}

      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
      {editing ? <div className="flex justify-end gap-3">{actions}</div> : <SheetFooter className="flex justify-end gap-3">{actions}</SheetFooter>}

      {editing && (
        <div className="space-y-3 border-t border-reef pt-5">
          {confirm === 'delete' && (
            <>
              <Notice tone="error">Excluir esta compra remove todas as parcelas das faturas.</Notice>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setConfirm(null)}>Voltar</Button>
                <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(purchase.id, { onSuccess: () => { toast('Compra excluída.'); onClose() } })}>Excluir de vez</Button>
              </div>
            </>
          )}
          {confirm === 'cancel' && (
            <>
              <Notice tone="error">Cancelar remove as parcelas que ainda estão em faturas sem pagamento. As já pagas ficam. Se o banco devolveu algum valor, lance um estorno.</Notice>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setConfirm(null)}>Voltar</Button>
                <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate(purchase.id, { onSuccess: (n) => { toast(n === 1 ? '1 parcela cancelada.' : `${n} parcelas canceladas.`); onClose() } })}>Cancelar parcelas</Button>
              </div>
            </>
          )}
          {confirm === null && (
            <div className="flex flex-wrap gap-3">
              {!locked && <Button variant="danger" onClick={() => setConfirm('delete')}>Excluir compra</Button>}
              {locked && !purchase.canceled && purchase.installmentsCount > 1 && <Button variant="danger" onClick={() => setConfirm('cancel')}>Cancelar parcelas restantes</Button>}
            </div>
          )}
        </div>
      )}
    </form>
  )
}

/** Carrega a compra (edição) e descobre se alguma parcela está em fatura com pagamento. */
function EditLoader({ card, purchaseId, onClose }: { card: Card; purchaseId: string; onClose: () => void }) {
  const purchase = usePurchase(purchaseId)
  const entries = usePurchaseEntries(purchaseId)
  const invoices = useCardInvoices(card.id)
  if (purchase.isError) return <Notice tone="error">{friendlyError(purchase.error)}</Notice>
  if (purchase.isPending || entries.isPending || invoices.isPending) return <p className="text-fog">Carregando…</p>
  if (!purchase.data) return <p className="text-fog">Esta compra não existe mais ou você não tem acesso a ela.</p>
  const paid = new Set((invoices.data ?? []).filter((i) => i.paidCents > 0).map((i) => i.id))
  const locked = (entries.data ?? []).some((e) => paid.has(e.invoiceId))
  return <Form card={card} purchase={purchase.data} locked={locked} onClose={onClose} />
}

export function PurchaseSheet({ card, open, onClose, purchaseId = null }: { card: Card; open: boolean; onClose: () => void; purchaseId?: string | null }) {
  return (
    <Sheet open={open} onClose={onClose} title={purchaseId ? 'Compra no cartão' : `Nova compra · ${card.name}`}>
      {purchaseId ? <EditLoader card={card} purchaseId={purchaseId} onClose={onClose} /> : <Form card={card} locked={false} onClose={onClose} />}
    </Sheet>
  )
}
