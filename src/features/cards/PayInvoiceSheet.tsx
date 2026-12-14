import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useWallets } from '@/features/wallets/hooks'
import { formatDateBR, monthLabel, todayISO } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { formatCents } from '@/lib/money'
import { cardPaymentSchema, parseForm } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Card, CardInvoice } from '@/types/domain'
import type { PaymentInput } from './api'
import { usePayInvoice } from './hooks'

function Form({ card, invoice, onClose }: { card: Card; invoice: CardInvoice; onClose: () => void }) {
  const wallets = useWallets()
  const pay = usePayInvoice()
  const toast = useToast()
  const requestId = useRef(newRequestId())
  const { errors, setErrors, clear } = useFieldErrors()
  const [amount, setAmount] = useState(invoice.dueCents)
  const [pending, setPending] = useState<PaymentInput | null>(null) // dados conferidos, aguardando confirmação

  // o vale-alimentação nunca paga fatura; só carteiras em que a pessoa pode lançar
  const usable = useMemo(() => (wallets.data ?? []).filter((w) => w.canWrite && w.kind !== 'meal_voucher'), [wallets.data])
  const initialWallet = usable.some((w) => w.id === card.defaultWalletId) ? (card.defaultWalletId ?? '') : (usable[0]?.id ?? '')
  // null = a pessoa ainda não escolheu; segue a sugestão (que pode chegar depois que as carteiras carregam)
  const [chosen, setChosen] = useState<string | null>(null)
  const walletId = chosen ?? initialWallet
  const wallet = usable.find((w) => w.id === (pending?.walletId ?? walletId))

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    pay.reset()
    const parsed = parseForm(cardPaymentSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    const d = parsed.data
    if (d.amount_cents > invoice.dueCents) return setErrors({ amount_cents: `Falta pagar ${formatCents(invoice.dueCents)} nesta fatura.` })
    setErrors({})
    setPending({ invoiceId: invoice.id, amountCents: d.amount_cents, paidOn: d.paid_on, walletId: d.wallet_id, note: d.note, requestId: requestId.current })
  }

  function onConfirm() {
    if (!pending) return
    pay.mutate(pending, {
      onSuccess: () => {
        toast(`Pagamento de ${formatCents(pending.amountCents)} registrado.`)
        onClose()
      },
    })
  }

  if (pending) {
    return (
      <div className="space-y-5">
        <dl className="space-y-3 text-sm">
          <div><dt className="text-fog">Valor</dt><dd className="font-display text-3xl font-medium tabular-nums">{formatCents(pending.amountCents)}</dd></div>
          <div><dt className="text-fog">Fatura</dt><dd>{monthLabel(invoice.month)} · {card.name}</dd></div>
          <div><dt className="text-fog">Data do pagamento</dt><dd>{formatDateBR(pending.paidOn)}</dd></div>
          <div><dt className="text-fog">Carteira</dt><dd>{wallet ? wallet.name : 'Nenhuma (pago fora do app)'}</dd></div>
        </dl>
        <p className="text-sm text-fog">
          {wallet
            ? `Sai ${formatCents(pending.amountCents)} de ${wallet.name} como "Pagamento de fatura". Não conta como despesa de novo: as compras já contaram nas parcelas.`
            : 'A fatura fica marcada como paga, sem mexer em nenhum saldo.'}
          {pending.amountCents < invoice.dueCents && ` Ainda vão faltar ${formatCents(invoice.dueCents - pending.amountCents)}.`}
        </p>
        {pay.isError && <Notice tone="error">{friendlyError(pay.error)}</Notice>}
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => { pay.reset(); setPending(null) }}>Voltar</Button>
          <Button loading={pay.isPending} onClick={onConfirm}>Confirmar pagamento</Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <p className="text-sm text-fog">
        Total {formatCents(invoice.totalCents)} · pago {formatCents(invoice.paidCents)} · <span className="text-foam">falta {formatCents(invoice.dueCents)}</span> · vence {formatDateBR(invoice.dueOn)}
      </p>
      <MoneyField label="Valor do pagamento" value={amount} onChange={(c) => { setAmount(c); clear('amount_cents') }} error={errors.amount_cents} hint="Pode ser parcial. Não pode passar do que falta pagar." autoFocus />
      <SelectField
        label="Pagar com a carteira" name="wallet_id" value={walletId} onChange={(e) => setChosen(e.target.value)} error={errors.wallet_id}
        hint="O vale-alimentação não paga fatura. Sem carteira, a fatura é marcada como paga e nenhum saldo muda."
      >
        {usable.map((w) => <option key={w.id} value={w.id}>{w.name} · {formatCents(w.balanceCents)}</option>)}
        <option value="">Nenhuma (paguei fora do app)</option>
      </SelectField>
      <TextField label="Data do pagamento" name="paid_on" type="date" defaultValue={todayISO()} min="2000-01-01" max={todayISO()} error={errors.paid_on} />
      <TextField label="Observação (opcional)" name="note" autoComplete="off" error={errors.note} />
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit">Continuar</Button>
      </div>
    </form>
  )
}

export function PayInvoiceSheet({ card, invoice, open, onClose }: { card: Card; invoice: CardInvoice; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Pagar fatura">
      <Form card={card} invoice={invoice} onClose={onClose} />
    </Sheet>
  )
}
