import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { friendlyError } from '@/lib/errors'
import { formatCents } from '@/lib/money'
import { CardForm } from './CardForm'
import { CardItem } from './CardItem'
import { useCards } from './hooks'

export function CardsPage() {
  const cards = useCards()
  const [creating, setCreating] = useState(false)
  const [showArchived, setShowArchived] = useState(false)

  const all = cards.data ?? []
  const active = all.filter((c) => !c.archived)
  const archived = all.filter((c) => c.archived)
  const outstanding = active.reduce((s, c) => s + c.summary.outstandingCents, 0)

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Cartões</h1>
          <p className="mt-1 text-fog">Compras parceladas viram despesa no mês de cada fatura. Pagar a fatura tira o dinheiro da carteira.</p>
        </div>
        <Button onClick={() => setCreating(true)} className="shrink-0">
          <Plus className="size-4" aria-hidden />
          Novo
        </Button>
      </div>

      {cards.isPending && <p className="mt-8 text-fog">Carregando…</p>}
      {cards.isError && <div className="mt-8"><Notice tone="error">{friendlyError(cards.error)}</Notice></div>}

      {cards.data && active.length > 0 && (
        <section className="mt-8" aria-label="Resumo">
          <p className="text-sm text-fog">Em aberto nos cartões (faturas atuais e parcelas futuras)</p>
          <p className="font-display text-2xl font-medium tabular-nums">{formatCents(outstanding)}</p>
        </section>
      )}

      {cards.data && active.length === 0 && (
        <div className="mt-10 rounded-sheet border border-reef bg-harbor p-6 text-center">
          <p className="text-fog">Você ainda não cadastrou nenhum cartão.</p>
          <div className="mt-4"><Button onClick={() => setCreating(true)}>Cadastrar o primeiro</Button></div>
        </div>
      )}

      {active.length > 0 && (
        <ul className="mt-6 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
          {active.map((c) => <CardItem key={c.id} card={c} />)}
        </ul>
      )}

      {archived.length > 0 && (
        <div className="mt-8">
          <Button variant="ghost" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Ocultar arquivados' : `Ver arquivados (${archived.length})`}
          </Button>
          {showArchived && (
            <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
              {archived.map((c) => <CardItem key={c.id} card={c} />)}
            </ul>
          )}
        </div>
      )}

      <CardForm open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
