import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '@/components/ui/Button'
import { LoadError } from '@/components/ui/LoadError'
import { Notice } from '@/components/ui/Notice'
import { useToast } from '@/components/ui/Toast'
import { cn } from '@/lib/cn'
import { formatDateBR } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { formatCents } from '@/lib/money'
import { InvestmentForm } from './InvestmentForm'
import { InvestmentHistory } from './InvestmentHistory'
import { MovementSheet } from './MovementSheet'
import { ParticipantsSheet } from './ParticipantsSheet'
import { ValuationSheet } from './ValuationSheet'
import { formatQuantity, formatSigned, formatUnitPrice } from './format'
import { useArchiveInvestment, useInvestments } from './hooks'
import { canManage, canWrite, categoryLabel, indexLabel, isFixedIncome } from './labels'

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <div>
      <dt className="text-sm text-fog">{label}</dt>
      <dd className={cn('font-display text-xl font-medium tabular-nums', tone === 'good' && 'text-ledger', tone === 'bad' && 'text-coral')}>{value}</dd>
    </div>
  )
}

export function InvestmentDetailPage() {
  const { id = '' } = useParams()
  const investments = useInvestments()
  const archive = useArchiveInvestment()
  const navigate = useNavigate()
  const toast = useToast()
  const [sheet, setSheet] = useState<'movement' | 'valuation' | 'edit' | 'people' | null>(null)
  const [confirming, setConfirming] = useState(false)

  if (investments.isPending) return <p className="text-fog">Carregando…</p>
  if (investments.isError) return <LoadError queries={[investments]} />
  const inv = investments.data?.find((i) => i.id === id)
  if (!inv) {
    return (
      <div className="space-y-4">
        <p className="text-fog">Este investimento não existe, foi arquivado ou você não tem acesso a ele.</p>
        <Link to="/investimentos" className="font-medium text-accent hover:underline">Voltar para Investimentos</Link>
      </div>
    )
  }

  const p = inv.position
  const byQuantity = inv.valuationMode === 'unit_price'
  const unrealized = p.marketValueCents === null ? null : p.marketValueCents - p.costBasisCents

  return (
    <div>
      <Link to="/investimentos" className="-my-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-fog hover:text-foam">
        <ArrowLeft className="size-4" aria-hidden />
        Investimentos
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">{inv.name}</h1>
      <p className="mt-1 text-fog">
        {[inv.ticker, categoryLabel[inv.category], inv.institution, inv.visibility === 'shared' ? 'Compartilhado' : 'Só você'].filter(Boolean).join(' · ')}
      </p>
      {isFixedIncome(inv.category) && (inv.contractedRatePct !== null || inv.indexKind || inv.maturityOn) && (
        <p className="mt-1 text-sm text-fog">
          {[
            inv.contractedRatePct !== null ? `${inv.contractedRatePct.toString().replace('.', ',')}%` : null,
            inv.indexKind ? indexLabel[inv.indexKind] : null,
            inv.maturityOn ? `vence em ${formatDateBR(inv.maturityOn)}` : null,
          ].filter(Boolean).join(' · ')}
        </p>
      )}

      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5">
        {byQuantity && <Metric label="Quantidade" value={formatQuantity(p.quantity)} />}
        {byQuantity && <Metric label="Preço médio" value={formatUnitPrice(p.avgPriceCents)} />}
        <Metric label="Valor investido (custo)" value={formatCents(p.costBasisCents)} />
        <Metric label="Valor de mercado" value={p.marketValueCents === null ? '—' : formatCents(p.marketValueCents)} />
        <Metric label="Resultado não realizado" value={unrealized === null ? '—' : formatSigned(unrealized)} {...(unrealized === null ? {} : { tone: unrealized >= 0 ? ('good' as const) : ('bad' as const) })} />
        <Metric label="Resultado realizado" value={formatSigned(p.realizedResultCents)} {...(p.realizedResultCents === 0 ? {} : { tone: p.realizedResultCents > 0 ? ('good' as const) : ('bad' as const) })} />
        <Metric label="Proventos recebidos" value={formatCents(p.incomeReceivedCents)} />
        <Metric label="Total aportado" value={formatCents(p.capitalInCents)} />
      </dl>
      <p className="mt-4 text-sm text-fog">
        {p.valuationAsOf
          ? `Valor avaliado em ${formatDateBR(p.valuationAsOf)}, como você informou.`
          : p.movementsCount > 0
            ? 'Sem preço informado: o valor de mercado fica em branco até você usar "Atualizar valor".'
            : 'Registre o primeiro movimento para começar.'}
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        {canWrite(inv) && <Button onClick={() => setSheet('movement')}>Novo movimento</Button>}
        {canWrite(inv) && <Button variant="secondary" onClick={() => setSheet('valuation')}>Atualizar valor</Button>}
        {canManage(inv) && <Button variant="secondary" onClick={() => setSheet('edit')}>Editar</Button>}
        {canManage(inv) && inv.visibility === 'shared' && <Button variant="secondary" onClick={() => setSheet('people')}>Participantes</Button>}
      </div>

      <InvestmentHistory investment={inv} />

      {canManage(inv) && (
        <div className="mt-12 border-t border-reef pt-6">
          {confirming ? (
            <div className="space-y-3">
              <Notice tone="error">Arquivar tira este investimento da lista. O histórico de movimentos é mantido, mas ele deixa de aceitar novos movimentos.</Notice>
              {archive.isError && <Notice tone="error">{friendlyError(archive.error)}</Notice>}
              <div className="flex gap-3">
                <Button variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button>
                <Button variant="danger" loading={archive.isPending} onClick={() => archive.mutate(inv.id, { onSuccess: () => { toast('Investimento arquivado.'); void navigate('/investimentos') } })}>Arquivar</Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirming(true)}>Arquivar investimento</Button>
          )}
        </div>
      )}

      <MovementSheet investment={inv} open={sheet === 'movement'} onClose={() => setSheet(null)} />
      <ValuationSheet investment={inv} open={sheet === 'valuation'} onClose={() => setSheet(null)} />
      <InvestmentForm investment={inv} open={sheet === 'edit'} onClose={() => setSheet(null)} />
      <ParticipantsSheet investment={inv} open={sheet === 'people'} onClose={() => setSheet(null)} />
    </div>
  )
}
