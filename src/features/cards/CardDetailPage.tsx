import { ArrowLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { LoadError } from '@/components/ui/LoadError'
import { Notice } from '@/components/ui/Notice'
import { useToast } from '@/components/ui/Toast'
import { cn } from '@/lib/cn'
import { formatDateBR, monthLabel } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { formatCents } from '@/lib/money'
import { CardForm } from './CardForm'
import { CardParticipantsSheet } from './CardParticipantsSheet'
import { PurchaseSheet } from './PurchaseSheet'
import { StatusBadge } from './StatusBadge'
import { useArchiveCard, useCardInvoices, useCards } from './hooks'
import { canManage, canWrite, cycleText, dueInfo, openMonthText } from './labels'

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'bad' | undefined }) {
  return (
    <div>
      <dt className="text-sm text-fog">{label}</dt>
      <dd className={cn('font-display text-xl font-medium tabular-nums', tone === 'bad' && 'text-coral')}>{value}</dd>
    </div>
  )
}

export function CardDetailPage() {
  const { id = '' } = useParams()
  const cards = useCards()
  const invoices = useCardInvoices(id)
  const archive = useArchiveCard()
  const navigate = useNavigate()
  const toast = useToast()
  const [sheet, setSheet] = useState<'purchase' | 'edit' | 'people' | null>(null)
  const [confirming, setConfirming] = useState(false)

  if (cards.isPending) return <p className="text-fog">Carregando…</p>
  if (cards.isError) return <LoadError queries={[cards]} />
  const card = cards.data?.find((c) => c.id === id)
  if (!card) {
    return (
      <div className="space-y-4">
        <p className="text-fog">Este cartão não existe ou você não tem acesso a ele.</p>
        <Link to="/cartoes" className="font-medium text-accent hover:underline">Voltar para Cartões</Link>
      </div>
    )
  }
  const s = card.summary

  return (
    <div>
      <Link to="/cartoes" className="-my-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-fog hover:text-foam">
        <ArrowLeft className="size-4" aria-hidden />
        Cartões
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">{card.name}</h1>
      <p className="mt-1 text-fog">
        {[card.label, cycleText(card), card.visibility === 'shared' ? 'Compartilhado' : 'Só você', card.archived ? 'Arquivado' : null].filter(Boolean).join(' · ')}
      </p>

      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5">
        <Metric label={`Fatura aberta (${openMonthText(s.openMonth)})`} value={formatCents(s.openTotalCents)} />
        <Metric label="Fecha em" value={s.openClosingOn ? formatDateBR(s.openClosingOn) : '—'} />
        {s.nextDue ? (
          <Metric label={dueInfo(s.nextDue.dueOn).text} value={formatCents(s.nextDue.dueCents)} tone={dueInfo(s.nextDue.dueOn).late ? 'bad' : undefined} />
        ) : (
          <Metric label="Próximo vencimento" value="Nada a pagar" />
        )}
        <Metric label="Em aberto (com parcelas futuras)" value={formatCents(s.outstandingCents)} />
        {s.availableCents !== null && card.limitCents !== null && (
          <Metric label={`Limite disponível de ${formatCents(card.limitCents)}`} value={formatCents(s.availableCents)} tone={s.availableCents < 0 ? 'bad' : undefined} />
        )}
      </dl>
      {s.availableCents !== null && s.availableCents < 0 && <p className="mt-3 text-sm text-coral">As compras passaram do limite cadastrado.</p>}

      {!card.defaultWalletId && !card.archived && canManage(card) && (
        <div className="mt-6 rounded-row border border-reef bg-harbor px-4 py-3 text-sm text-fog">
          <p>Este cartão não tem conta vinculada. Escolha a conta que paga a fatura para as compras aparecerem no histórico dela.</p>
          <button type="button" onClick={() => setSheet('edit')} className="min-h-11 font-medium text-accent hover:underline">Vincular conta</button>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {canWrite(card) && !card.archived && <Button onClick={() => setSheet('purchase')}>Nova compra</Button>}
        {canManage(card) && !card.archived && <Button variant="secondary" onClick={() => setSheet('edit')}>Editar</Button>}
        {canManage(card) && card.visibility === 'shared' && <Button variant="secondary" onClick={() => setSheet('people')}>Participantes</Button>}
      </div>

      <section className="mt-10" aria-labelledby="faturas">
        <h2 id="faturas" className="text-lg font-semibold">Faturas</h2>
        {invoices.isPending && <p className="mt-3 text-fog">Carregando…</p>}
        <LoadError queries={[invoices]} className="mt-3" />
        {invoices.data && invoices.data.length === 0 && (
          <div className="mt-3 rounded-sheet border border-reef bg-harbor p-6 text-center">
            <p className="text-fog">Nenhuma compra neste cartão ainda.</p>
            {canWrite(card) && !card.archived && <div className="mt-4"><Button onClick={() => setSheet('purchase')}>Registrar a primeira</Button></div>}
          </div>
        )}
        {invoices.data && invoices.data.length > 0 && (
          <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {invoices.data.map((inv) => (
              <li key={inv.id}>
                <Link to={`/cartoes/${card.id}/faturas/${inv.month}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-tide/50">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium first-letter:uppercase">{monthLabel(inv.month)}</p>
                    <p className="flex flex-wrap items-center gap-2 text-sm text-fog">
                      <span>vence {formatDateBR(inv.dueOn)}</span>
                      <StatusBadge status={inv.status} overdue={inv.isOverdue} future={inv.month > s.openMonth} />
                    </p>
                  </div>
                  <span className="font-display text-lg font-medium tabular-nums">{formatCents(inv.totalCents)}</span>
                  <ChevronRight className="size-5 shrink-0 text-fog" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage(card) && !card.archived && (
        <div className="mt-12 border-t border-reef pt-6">
          {confirming ? (
            <div className="space-y-3">
              <Notice tone="error">Arquivar impede compras novas. As faturas continuam visíveis e podem ser pagas.</Notice>
              {archive.isError && <Notice tone="error">{friendlyError(archive.error)}</Notice>}
              <div className="flex gap-3">
                <Button variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button>
                <Button variant="danger" loading={archive.isPending} onClick={() => archive.mutate(card.id, { onSuccess: () => { toast('Cartão arquivado.'); void navigate('/cartoes') } })}>Arquivar</Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirming(true)}>Arquivar cartão</Button>
          )}
        </div>
      )}

      <PurchaseSheet card={card} open={sheet === 'purchase'} onClose={() => setSheet(null)} />
      <CardForm card={card} open={sheet === 'edit'} onClose={() => setSheet(null)} />
      <CardParticipantsSheet card={card} open={sheet === 'people'} onClose={() => setSheet(null)} />
    </div>
  )
}
