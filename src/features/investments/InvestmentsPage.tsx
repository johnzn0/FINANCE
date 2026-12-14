import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { friendlyError } from '@/lib/errors'
import { formatCents } from '@/lib/money'
import { InvestmentCard } from './InvestmentCard'
import { InvestmentForm } from './InvestmentForm'
import { useInvestments } from './hooks'

export function InvestmentsPage() {
  const investments = useInvestments()
  const [creating, setCreating] = useState(false)

  const list = investments.data ?? []
  const open = list.filter((i) => i.position.movementsCount > 0)
  const cost = list.reduce((s, i) => s + i.position.costBasisCents, 0)
  const withoutPrice = open.filter((i) => i.position.marketValueCents === null && i.position.costBasisCents > 0)
  // sem preço informado, a posição entra pelo custo (e a tela avisa)
  const market = list.reduce((s, i) => s + (i.position.marketValueCents ?? i.position.costBasisCents), 0)

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Investimentos</h1>
          <p className="mt-1 text-fog">Ações, FIIs, renda fixa e mais. Separado do saldo das carteiras.</p>
        </div>
        <Button onClick={() => setCreating(true)} className="shrink-0">
          <Plus className="size-4" aria-hidden />
          Novo
        </Button>
      </div>

      {investments.isPending && <p className="mt-8 text-fog">Carregando…</p>}
      {investments.isError && <div className="mt-8"><Notice tone="error">{friendlyError(investments.error)}</Notice></div>}

      {investments.data && list.length > 0 && (
        <section className="mt-8 grid grid-cols-2 gap-6" aria-label="Resumo">
          <div>
            <p className="text-sm text-fog">Valor investido (custo)</p>
            <p className="font-display text-2xl font-medium tabular-nums">{formatCents(cost)}</p>
          </div>
          <div>
            <p className="text-sm text-fog">Valor de mercado</p>
            <p className="font-display text-2xl font-medium tabular-nums">{formatCents(market)}</p>
          </div>
          {withoutPrice.length > 0 && (
            <p className="col-span-2 -mt-2 text-sm text-fog">
              {withoutPrice.length === 1 ? '1 investimento está' : `${withoutPrice.length} investimentos estão`} sem preço informado e contam pelo custo. Abra o investimento e use "Atualizar valor".
            </p>
          )}
        </section>
      )}

      {investments.data && list.length === 0 && (
        <div className="mt-10 rounded-sheet border border-reef bg-harbor p-6 text-center">
          <p className="text-fog">Você ainda não cadastrou nenhum investimento.</p>
          <div className="mt-4"><Button onClick={() => setCreating(true)}>Cadastrar o primeiro</Button></div>
        </div>
      )}

      {list.length > 0 && (
        <ul className="mt-8 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
          {list.map((i) => <InvestmentCard key={i.id} investment={i} />)}
        </ul>
      )}

      <InvestmentForm open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
