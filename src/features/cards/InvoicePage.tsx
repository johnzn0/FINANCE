import { ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { useToast } from '@/components/ui/Toast'
import { useCategories } from '@/features/transactions/hooks'
import { useWallets } from '@/features/wallets/hooks'
import { cn } from '@/lib/cn'
import { formatDateBR } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { formatCents } from '@/lib/money'
import type { Card, CardInvoice, CardPayment } from '@/types/domain'
import { PayInvoiceSheet } from './PayInvoiceSheet'
import { PurchaseSheet } from './PurchaseSheet'
import { StatusBadge } from './StatusBadge'
import { useCardInvoices, useCards, useDeletePayment, useInvoiceEntries, useInvoicePayments } from './hooks'
import { canWrite, installmentText, invoiceTitle, signedExpense } from './labels'

function PaymentRow({ payment, card, walletName }: { payment: CardPayment; card: Card; walletName: string }) {
  const del = useDeletePayment()
  const toast = useToast()
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="px-4 py-3.5">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{formatDateBR(payment.paidOn)}</p>
          <p className="truncate text-sm text-fog">{[walletName, payment.note].filter(Boolean).join(' · ')}</p>
        </div>
        <span className="font-display text-lg font-medium tabular-nums">{formatCents(payment.amountCents)}</span>
        {canWrite(card) && !confirming && (
          <Button variant="ghost" className="min-h-10 px-3 text-sm" onClick={() => setConfirming(true)}>Estornar</Button>
        )}
      </div>
      {confirming && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-fog">O pagamento sai da fatura{payment.walletId ? ' e o valor volta para a carteira' : ''}.</p>
          {del.isError && <Notice tone="error">{friendlyError(del.error)}</Notice>}
          <div className="flex gap-3">
            <Button variant="ghost" onClick={() => setConfirming(false)}>Manter</Button>
            <Button variant="danger" loading={del.isPending} onClick={() => del.mutate(payment.id, { onSuccess: () => toast('Pagamento estornado.') })}>Estornar pagamento</Button>
          </div>
        </div>
      )}
    </li>
  )
}

function Totals({ invoice }: { invoice: CardInvoice }) {
  const rows: Array<[string, number, boolean?]> = [
    ['Compras', invoice.chargesCents],
    ['Estornos', -invoice.creditsCents],
    ['Pago', -invoice.paidCents],
  ]
  return (
    <dl className="mt-6 space-y-2 rounded-sheet border border-reef bg-harbor p-5">
      {rows.filter(([, v]) => v !== 0).map(([label, v]) => (
        <div key={label} className="flex justify-between text-fog">
          <dt>{label}</dt>
          <dd className="tabular-nums">{formatCents(v)}</dd>
        </div>
      ))}
      <div className="flex justify-between border-t border-reef pt-2 text-lg font-semibold">
        <dt>{invoice.totalCents < 0 ? 'Saldo a favor' : 'A pagar'}</dt>
        <dd className={cn('tabular-nums', invoice.isOverdue && 'text-coral')}>{formatCents(invoice.totalCents < 0 ? -invoice.totalCents : invoice.dueCents)}</dd>
      </div>
    </dl>
  )
}

export function InvoicePage() {
  const { id = '', month = '' } = useParams()
  const cards = useCards()
  const invoices = useCardInvoices(id)
  const card = cards.data?.find((c) => c.id === id)
  const invoice = invoices.data?.find((i) => i.month === month)
  const entries = useInvoiceEntries(invoice?.id)
  const payments = useInvoicePayments(invoice?.id)
  const wallets = useWallets()
  const categories = useCategories()
  const [sheet, setSheet] = useState<'pay' | 'new' | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  const walletName = useMemo(() => new Map((wallets.data ?? []).map((w) => [w.id, w.name])), [wallets.data])
  const categoryName = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c.name])), [categories.data])

  if (cards.isPending || invoices.isPending) return <p className="text-fog">Carregando…</p>
  const error = cards.error ?? invoices.error
  if (error) return <Notice tone="error">{friendlyError(error)}</Notice>
  if (!card || !invoice) {
    return (
      <div className="space-y-4">
        <p className="text-fog">Esta fatura não existe ou você não tem acesso a ela.</p>
        <Link to={card ? `/cartoes/${card.id}` : '/cartoes'} className="font-medium text-ledger hover:underline">Voltar</Link>
      </div>
    )
  }

  return (
    <div>
      <Link to={`/cartoes/${card.id}`} className="inline-flex items-center gap-1.5 text-sm text-fog hover:text-foam">
        <ArrowLeft className="size-4" aria-hidden />
        {card.name}
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">{invoiceTitle(invoice.month)}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-fog">
        <StatusBadge status={invoice.status} overdue={invoice.isOverdue} />
        <span>Fecha em {formatDateBR(invoice.closingOn)} · vence em {formatDateBR(invoice.dueOn)}</span>
      </p>

      <Totals invoice={invoice} />

      <div className="mt-6 flex flex-wrap gap-3">
        {canWrite(card) && invoice.dueCents > 0 && <Button onClick={() => setSheet('pay')}>Pagar fatura</Button>}
        {canWrite(card) && !card.archived && <Button variant="secondary" onClick={() => setSheet('new')}>Nova compra</Button>}
      </div>

      <section className="mt-10" aria-labelledby="compras">
        <h2 id="compras" className="text-lg font-semibold">Compras e parcelas</h2>
        {entries.isPending && <p className="mt-3 text-fog">Carregando…</p>}
        {entries.isError && <div className="mt-3"><Notice tone="error">{friendlyError(entries.error)}</Notice></div>}
        {entries.data && entries.data.length === 0 && <p className="mt-3 text-fog">Nenhuma parcela nesta fatura.</p>}
        {entries.data && entries.data.length > 0 && (
          <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {entries.data.map((e) => {
              const body = (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{e.description}</p>
                    <p className="truncate text-sm text-fog">
                      {[installmentText(e), `compra em ${formatDateBR(e.purchasedOn)}`, categoryName.get(e.categoryId ?? '')].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className={cn('font-display text-lg font-medium tabular-nums', e.kind === 'refund' && 'text-ledger')}>{formatCents(signedExpense(e))}</span>
                </>
              )
              return (
                <li key={e.id}>
                  {canWrite(card) ? (
                    <button type="button" className="flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-tide/50" onClick={() => setEditing(e.purchaseId)} aria-label={`Abrir compra ${e.description}`}>
                      {body}
                    </button>
                  ) : (
                    <div className="flex items-center gap-4 px-4 py-3.5">{body}</div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="mt-10" aria-labelledby="pagamentos">
        <h2 id="pagamentos" className="text-lg font-semibold">Pagamentos</h2>
        {payments.isError && <div className="mt-3"><Notice tone="error">{friendlyError(payments.error)}</Notice></div>}
        {payments.data && payments.data.length === 0 && <p className="mt-3 text-fog">Nenhum pagamento registrado.</p>}
        {payments.data && payments.data.length > 0 && (
          <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {payments.data.map((p) => (
              <PaymentRow key={p.id} payment={p} card={card} walletName={p.walletId ? walletName.get(p.walletId) ?? 'Carteira' : 'Pago fora do app'} />
            ))}
          </ul>
        )}
      </section>

      <PayInvoiceSheet card={card} invoice={invoice} open={sheet === 'pay'} onClose={() => setSheet(null)} />
      <PurchaseSheet card={card} open={sheet === 'new'} onClose={() => setSheet(null)} />
      <PurchaseSheet card={card} open={editing !== null} purchaseId={editing} onClose={() => setEditing(null)} />
    </div>
  )
}
