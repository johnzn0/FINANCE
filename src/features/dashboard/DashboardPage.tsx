import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { LoadError } from '@/components/ui/LoadError'
import { LogoMark } from '@/components/ui/Logo'
import { useProfile } from '@/features/account/hooks'
import { CardEntryRow } from '@/features/cards/CardEntryRow'
import { useCards, useMonthCardEntries } from '@/features/cards/hooks'
import { mergeEntries } from '@/features/transactions/entries'
import { useCategories, useMonthTransactions } from '@/features/transactions/hooks'
import { useNewTransaction } from '@/features/transactions/sheetContext'
import { monthTotals } from '@/features/transactions/totals'
import { TransactionRow } from '@/features/transactions/TransactionRow'
import { useWallets } from '@/features/wallets/hooks'
import { kindColor } from '@/features/wallets/labels'
import { WalletRow } from '@/features/wallets/WalletRow'
import { cn } from '@/lib/cn'
import { currentMonth, monthName } from '@/lib/dates'
import { balanceTone, formatCents } from '@/lib/money'
import type { Wallet } from '@/types/domain'
import { BillsToPay } from './BillsToPay'
import { LedgerStrip } from './LedgerStrip'

const sum = (wallets: Wallet[]) => wallets.reduce((s, w) => s + w.balanceCents, 0)
const linkClass = 'inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline'

/** Valor em destaque; `null` = ainda não carregou (ou falhou) e aparece como "—", nunca como R$ 0,00. */
function Amount({ cents, tone, className }: { cents: number | null; tone?: string | undefined; className?: string }) {
  return (
    <p className={cn('font-display tabular-nums', className ?? 'text-[clamp(1.125rem,6vw,1.5rem)] font-medium', cents !== null && (tone ?? balanceTone(cents)))}>
      {cents === null ? '—' : formatCents(cents)}
    </p>
  )
}

function Legend({ color, children }: { color: string; children: string }) {
  return (
    <h2 className="flex items-center gap-1.5 font-sans text-sm font-normal tracking-normal text-fog">
      <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
      {children}
    </h2>
  )
}

export function DashboardPage() {
  const openNew = useNewTransaction()
  const wallets = useWallets()
  const profile = useProfile()
  const month = currentMonth()
  const monthTx = useMonthTransactions(month)
  const categories = useCategories()
  const cardEntries = useMonthCardEntries(month)
  const cards = useCards()

  const list = wallets.data ?? []
  const vouchers = list.filter((w) => w.kind === 'meal_voucher')
  const accounts = list.filter((w) => w.kind !== 'meal_voucher')
  const firstName = profile.data?.displayName.split(' ')[0]

  const txs = monthTx.data ?? []
  const monthReady = Boolean(monthTx.data && cardEntries.data)
  // Despesas = carteiras + parcelas de cartão do mês da fatura; o pagamento da fatura é neutro.
  const { income, expense, cardExpense } = monthTotals(txs, cardEntries.data ?? [])
  const latest = mergeEntries(txs, cardEntries.data ?? []).slice(0, 5)
  const cardName = new Map((cards.data ?? []).map((c) => [c.id, c.name]))
  const walletName = new Map(list.map((w) => [w.id, w.name]))
  const categoryById = new Map((categories.data ?? []).map((c) => [c.id, c]))

  return (
    <div>
      <div className="flex min-h-11 items-center gap-2.5 pr-14 md:pr-0">
        <LogoMark className="size-9 shrink-0 md:hidden" />
        <p className="truncate text-lg font-medium md:text-base md:font-normal md:text-fog">{firstName ? `Olá, ${firstName}` : 'Olá'}</p>
      </div>

      <LoadError queries={[wallets, monthTx, cardEntries, cards, categories]} className="mt-3" />

      <section aria-labelledby="total" className="mt-2">
        <h1 id="total" className="font-sans text-sm font-normal tracking-normal text-fog">Saldo total</h1>
        <Amount cents={wallets.data ? sum(list) : null} className="text-[clamp(2.25rem,12.3vw,3rem)] font-semibold tracking-tight sm:text-6xl" />
        <div className="mt-3.5 md:mt-6">
          <LedgerStrip
            parts={[
              { label: 'Conta e dinheiro', cents: sum(accounts), color: kindColor.bank_account },
              { label: 'Vale-alimentação', cents: sum(vouchers), color: kindColor.meal_voucher },
            ]}
          />
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-4">
          <div>
            <Legend color={kindColor.bank_account}>Conta e dinheiro</Legend>
            <Amount cents={wallets.data ? sum(accounts) : null} />
          </div>
          <div>
            <Legend color={kindColor.meal_voucher}>Vale-alimentação</Legend>
            {wallets.data && vouchers.length === 0 ? (
              <p className="text-sm text-fog">
                Nenhum cadastrado. <Link to="/carteiras" className={linkClass}>Adicionar em Carteiras</Link>
              </p>
            ) : (
              <Amount cents={wallets.data ? sum(vouchers) : null} />
            )}
          </div>
        </div>
      </section>

      <section className="mt-5 md:mt-10" aria-labelledby="month">
        <h2 id="month" className="text-lg font-semibold first-letter:uppercase">{monthName(month)}</h2>
        <div className="mt-1.5 grid grid-cols-2 gap-4">
          <div>
            <p className="text-sm text-fog">Receitas</p>
            <Amount cents={monthTx.data ? income : null} tone="text-ledger" />
          </div>
          <div>
            <p className="text-sm text-fog">Despesas</p>
            <Amount cents={monthReady ? expense : null} tone="text-coral" />
            {monthReady && cardExpense !== 0 && <p className="text-sm text-fog">{formatCents(cardExpense)} no cartão</p>}
          </div>
        </div>
      </section>

      <BillsToPay cards={cards.data} />

      <section className="mt-5 md:mt-10" aria-labelledby="ultimas">
        <div className="flex min-h-11 items-center justify-between gap-4">
          <h2 id="ultimas" className="text-lg font-semibold">Últimas movimentações</h2>
          <Link to="/historico" className={linkClass}>Ver histórico</Link>
        </div>
        {(monthTx.isPending || cardEntries.isPending) && <p className="text-fog">Carregando…</p>}
        {monthReady && latest.length === 0 && (
          <div className="rounded-sheet border border-reef bg-harbor p-6 text-center">
            <p className="text-fog">Nenhum lançamento neste mês ainda.</p>
            <div className="mt-4">
              <Button onClick={() => openNew()}>Registrar o primeiro</Button>
            </div>
          </div>
        )}
        {latest.length > 0 && (
          <ul aria-labelledby="ultimas" className="divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {latest.map((i) =>
              i.type === 'tx' ? (
                <TransactionRow key={i.t.id} transaction={i.t} walletName={walletName.get(i.t.walletId) ?? 'Carteira'} category={categoryById.get(i.t.categoryId ?? '')} />
              ) : (
                <CardEntryRow key={`card-${i.e.id}`} entry={i.e} cardName={cardName.get(i.e.cardId) ?? 'Cartão'} category={categoryById.get(i.e.categoryId ?? '')} />
              ),
            )}
          </ul>
        )}
      </section>

      {wallets.data && (
        <section className="mt-5 md:mt-10" aria-labelledby="carteiras">
          <div className="flex min-h-11 items-center justify-between gap-4">
            <h2 id="carteiras" className="text-lg font-semibold">Carteiras</h2>
            <Link to="/carteiras" className={linkClass}>Ver todas</Link>
          </div>
          <ul className="divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {list.map((w) => <WalletRow key={w.id} wallet={w} />)}
          </ul>
        </section>
      )}
    </div>
  )
}
