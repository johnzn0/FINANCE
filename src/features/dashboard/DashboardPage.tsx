import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { useProfile } from '@/features/account/hooks'
import { CardEntryRow } from '@/features/cards/CardEntryRow'
import { useCards, useMonthCardEntries, useUpcomingCardPurchases } from '@/features/cards/hooks'
import { openMonthText, statusLabel } from '@/features/cards/labels'
import { UpcomingNotice } from '@/features/cards/UpcomingNotice'
import { mergeEntries } from '@/features/transactions/entries'
import { useCategories, useMonthTransactions } from '@/features/transactions/hooks'
import { useNewTransaction } from '@/features/transactions/sheetContext'
import { monthTotals } from '@/features/transactions/totals'
import { TransactionRow } from '@/features/transactions/TransactionRow'
import { useWallets } from '@/features/wallets/hooks'
import { WalletRow } from '@/features/wallets/WalletRow'
import { currentMonth, formatDateBR, monthName } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { cn } from '@/lib/cn'
import { balanceTone, formatCents } from '@/lib/money'
import type { Wallet } from '@/types/domain'
import { LedgerStrip } from './LedgerStrip'

const sum = (wallets: Wallet[]) => wallets.reduce((s, w) => s + w.balanceCents, 0)

export function DashboardPage() {
  const openNew = useNewTransaction()
  const wallets = useWallets()
  const profile = useProfile()
  const month = currentMonth()
  const monthTx = useMonthTransactions(month)
  const categories = useCategories()
  const cardEntries = useMonthCardEntries(month)
  const upcoming = useUpcomingCardPurchases(month)
  const cards = useCards()

  const list = wallets.data ?? []
  const vouchers = list.filter((w) => w.kind === 'meal_voucher')
  const accounts = list.filter((w) => w.kind !== 'meal_voucher')
  const firstName = profile.data?.displayName.split(' ')[0]

  const txs = monthTx.data ?? []
  // Despesas = carteiras + parcelas de cartão do mês da fatura; o pagamento da fatura é neutro.
  const { income, expense, cardExpense } = monthTotals(txs, cardEntries.data ?? [])
  const activeCards = (cards.data ?? []).filter((c) => !c.archived)
  const latest = mergeEntries(txs, cardEntries.data ?? []).slice(0, 5)
  const cardName = new Map((cards.data ?? []).map((c) => [c.id, c.name]))
  const walletName = new Map(list.map((w) => [w.id, w.name]))
  const categoryName = new Map((categories.data ?? []).map((c) => [c.id, c.name]))

  return (
    <div>
      <p className="text-fog">{firstName ? `Olá, ${firstName}` : 'Olá'}</p>

      {wallets.isError && (
        <div className="mt-4">
          <Notice tone="error">{friendlyError(wallets.error)}</Notice>
        </div>
      )}

      <section aria-labelledby="total" className="mt-2">
        <h1 id="total" className="sr-only">
          Saldo consolidado
        </h1>
        <p className={cn('font-display text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl', wallets.data && balanceTone(sum(list)))}>{wallets.data ? formatCents(sum(list)) : '—'}</p>
        <p className="mt-2 max-w-prose text-sm text-fog">
          Soma das suas carteiras, só para visualização. O vale-alimentação continua separado do dinheiro da conta.
        </p>
        <div className="mt-6">
          <LedgerStrip wallets={list} />
        </div>
      </section>

      {wallets.data && (
        <>
          <section className="mt-10 grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="text-sm font-medium text-fog">Em conta e dinheiro</h2>
              <p className={cn('mt-1 font-display text-2xl font-medium tabular-nums', balanceTone(sum(accounts)))}>{formatCents(sum(accounts))}</p>
            </div>
            <div>
              <h2 className="text-sm font-medium text-fog">Vale-alimentação</h2>
              {vouchers.length > 0 ? (
                <p className={cn('mt-1 font-display text-2xl font-medium tabular-nums', balanceTone(sum(vouchers)))}>{formatCents(sum(vouchers))}</p>
              ) : (
                <p className="mt-1 text-sm text-fog">
                  Nenhum cadastrado.{' '}
                  <Link to="/carteiras" className="font-medium text-accent hover:underline">
                    Adicionar em Carteiras
                  </Link>
                </p>
              )}
            </div>
          </section>

          <section className="mt-10" aria-labelledby="month">
            <h2 id="month" className="text-lg font-semibold first-letter:uppercase">
              {monthName(month)}
            </h2>
            {monthTx.isError && <div className="mt-3"><Notice tone="error">{friendlyError(monthTx.error)}</Notice></div>}
            {cardEntries.isError && <div className="mt-3"><Notice tone="error">{friendlyError(cardEntries.error)}</Notice></div>}
            {monthTx.data && (
              <>
                <div className="mt-3 grid grid-cols-2 gap-6">
                  <div>
                    <p className="text-sm text-fog">Receitas</p>
                    <p className="font-display text-2xl font-medium tabular-nums text-ledger">{formatCents(income)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-fog">Despesas</p>
                    <p className="font-display text-2xl font-medium tabular-nums text-coral">{formatCents(expense)}</p>
                    {cardExpense !== 0 && <p className="text-sm text-fog">{formatCents(cardExpense)} no cartão</p>}
                  </div>
                </div>

                {upcoming.isError && <div className="mt-6"><Notice tone="error">{friendlyError(upcoming.error)}</Notice></div>}
                {(upcoming.data?.length ?? 0) > 0 && <div className="mt-6"><UpcomingNotice entries={upcoming.data ?? []} /></div>}

                {txs.length === 0 && (cardEntries.data?.length ?? 0) === 0 ? (
                  <div className="mt-6 rounded-sheet border border-reef bg-harbor p-6 text-center">
                    <p className="text-fog">Nenhum lançamento neste mês ainda.</p>
                    <div className="mt-4">
                      <Button onClick={() => openNew()}>Registrar o primeiro</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-8 flex items-baseline justify-between">
                      <h3 id="ultimas" className="text-base font-semibold">Últimas movimentações</h3>
                      <Link to="/historico" className="text-sm font-medium text-accent hover:underline">
                        Ver histórico
                      </Link>
                    </div>
                    <ul aria-labelledby="ultimas" className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
                      {latest.map((i) =>
                        i.type === 'tx' ? (
                          <TransactionRow key={i.t.id} transaction={i.t} walletName={walletName.get(i.t.walletId) ?? 'Carteira'} categoryName={categoryName.get(i.t.categoryId ?? '')} />
                        ) : (
                          <CardEntryRow key={`card-${i.e.id}`} entry={i.e} cardName={cardName.get(i.e.cardId) ?? 'Cartão'} categoryName={categoryName.get(i.e.categoryId ?? '')} />
                        ),
                      )}
                    </ul>
                  </>
                )}
              </>
            )}
          </section>

          <section className="mt-10" aria-labelledby="cartoes">
            <div className="flex items-baseline justify-between">
              <h2 id="cartoes" className="text-lg font-semibold">Cartões</h2>
              {activeCards.length > 0 && (
                <Link to="/cartoes" className="text-sm font-medium text-accent hover:underline">
                  Ver todos
                </Link>
              )}
            </div>
            {cards.isError && <div className="mt-3"><Notice tone="error">{friendlyError(cards.error)}</Notice></div>}
            {cards.data && activeCards.length === 0 && (
              <p className="mt-2 text-sm text-fog">
                Nenhum cartão cadastrado.{' '}
                <Link to="/cartoes" className="font-medium text-accent hover:underline">
                  Adicionar em Cartões
                </Link>
              </p>
            )}
            {activeCards.length > 0 && (
              <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
                {activeCards.map((c) => (
                  <li key={c.id}>
                    <Link to={`/cartoes/${c.id}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-tide/50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{c.name}</p>
                        <p className="truncate text-sm text-fog">
                          {c.summary.nextDue
                            ? `Próximo vencimento ${formatDateBR(c.summary.nextDue.dueOn)} · ${formatCents(c.summary.nextDue.dueCents)} · ${statusLabel[c.summary.nextDue.status]}`
                            : 'Nada a pagar'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-fog">Aberta ({openMonthText(c.summary.openMonth)})</p>
                        <p className="font-display text-lg font-medium tabular-nums">{formatCents(c.summary.openTotalCents)}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-10">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">Carteiras</h2>
              <Link to="/carteiras" className="text-sm font-medium text-accent hover:underline">
                Ver todas
              </Link>
            </div>
            <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
              {list.map((w) => (
                <WalletRow key={w.id} wallet={w} />
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
