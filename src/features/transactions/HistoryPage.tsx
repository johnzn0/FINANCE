import { ChevronLeft, ChevronRight, Search, SlidersHorizontal } from 'lucide-react'
import { useCallback, useId, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { controlClass, Select } from '@/components/ui/Field'
import { LoadError } from '@/components/ui/LoadError'
import { Notice } from '@/components/ui/Notice'
import { CardEntryRow } from '@/features/cards/CardEntryRow'
import { CARD_MONTH_LIMIT } from '@/features/cards/api'
import { useCards, useMonthCardEntries, useUpcomingCardPurchases } from '@/features/cards/hooks'
import { canManage } from '@/features/cards/labels'
import { UpcomingNotice } from '@/features/cards/UpcomingNotice'
import { useWallets } from '@/features/wallets/hooks'
import { cn } from '@/lib/cn'
import { addMonths, currentMonth, dayLabel, monthLabel } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import type { CardExpenseEntry, Transaction } from '@/types/domain'
import { MONTH_LIMIT } from './api'
import { EditTransactionSheet } from './EditTransactionSheet'
import { mergeEntries } from './entries'
import type { HistoryItem } from './entries'
import { useCategories, useMonthTransactions } from './hooks'
import { isNeutral, isTransfer } from './labels'
import { useNewTransaction } from './sheetContext'
import { monthTotals } from './totals'
import { TransactionRow } from './TransactionRow'

type KindFilter = 'all' | 'income' | 'expense' | 'card' | 'transfer'

const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export function HistoryPage() {
  const openNew = useNewTransaction()
  const [month, setMonth] = useState(currentMonth())
  const [walletId, setWalletId] = useState('')
  const [kind, setKind] = useState<KindFilter>('all')
  const [categoryId, setCategoryId] = useState('') // '' = todas · 'none' = sem categoria
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Transaction | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  const filtersId = useId()

  const txs = useMonthTransactions(month)
  const wallets = useWallets()
  const categories = useCategories()
  const cardEntries = useMonthCardEntries(month)
  const upcoming = useUpcomingCardPurchases(month)
  const cards = useCards()

  const cardName = useMemo(() => new Map((cards.data ?? []).map((c) => [c.id, c.name])), [cards.data])
  const walletName = useMemo(() => new Map((wallets.data ?? []).map((w) => [w.id, w.name])), [wallets.data])
  const categoryById = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c])), [categories.data])

  const categoryGroups = useMemo(() => {
    const all = categories.data ?? []
    return [
      { label: 'Despesas', items: all.filter((c) => c.kind === 'expense' && !c.archived) },
      { label: 'Receitas', items: all.filter((c) => c.kind === 'income' && !c.archived) },
      { label: 'Arquivadas', items: all.filter((c) => c.archived) },
    ].filter((g) => g.items.length > 0)
  }, [categories.data])

  const filtered = useMemo(() => {
    const q = plain(search.trim())
    return (txs.data ?? []).filter((t) => {
      if (walletId && t.walletId !== walletId) return false
      if (kind === 'card') return false
      if (kind === 'transfer' ? !isTransfer(t) : kind !== 'all' && t.kind !== kind) return false
      // neutros (transferência, investimento, pagamento de fatura) não têm categoria por natureza
      if (categoryId && (categoryId === 'none' ? t.categoryId !== null || isNeutral(t) : t.categoryId !== categoryId)) return false
      if (q && !plain(`${t.description} ${t.note ?? ''} ${categoryById.get(t.categoryId ?? '')?.name ?? ''}`).includes(q)) return false
      return true
    })
  }, [txs.data, walletId, kind, search, categoryId, categoryById])

  // Conta de cada cartão: a que paga a fatura. Quem vê a parcela vê o cartão (mesma RLS), então o mapa é completo.
  const cardWallet = useMemo(() => new Map((cards.data ?? []).map((c) => [c.id, c.defaultWalletId])), [cards.data])

  // Parcelas de cartão: despesa no mês da fatura (data = vencimento), na conta vinculada ao cartão.
  // A compra não mexe no saldo da conta; o pagamento da fatura mexe, mas é neutro nos totais.
  const matchesCard = useCallback((e: CardExpenseEntry) => {
    if (kind !== 'all' && kind !== 'expense' && kind !== 'card') return false
    if (walletId && cardWallet.get(e.cardId) !== walletId) return false
    if (categoryId && e.categoryId !== (categoryId === 'none' ? null : categoryId)) return false
    const q = plain(search.trim())
    return !q || plain(`${e.description} ${e.note ?? ''} ${categoryById.get(e.categoryId ?? '')?.name ?? ''} ${cardName.get(e.cardId) ?? ''}`).includes(q)
  }, [walletId, kind, search, categoryId, categoryById, cardName, cardWallet])

  const filteredCard = useMemo(() => (cardEntries.data ?? []).filter(matchesCard), [cardEntries.data, matchesCard])
  const filteredUpcoming = useMemo(() => (upcoming.data ?? []).filter(matchesCard), [upcoming.data, matchesCard])

  // Com filtro de conta, compra de cartão sem conta não aparece em lugar nenhum: é preciso dizer isso.
  const unlinked = useMemo(
    () => (walletId ? (cards.data ?? []).filter((c) => !c.defaultWalletId && !c.archived && canManage(c)) : []),
    [cards.data, walletId],
  )

  const totals = useMemo(() => monthTotals(filtered, filteredCard), [filtered, filteredCard])

  const days = useMemo(() => {
    const map = new Map<string, HistoryItem[]>()
    for (const i of mergeEntries(filtered, filteredCard)) map.set(i.day, [...(map.get(i.day) ?? []), i])
    return [...map.entries()]
  }, [filtered, filteredCard])

  const activeFilters = [walletId !== '', kind !== 'all', categoryId !== ''].filter(Boolean).length
  const hasFilters = activeFilters > 0 || search.trim() !== ''
  const expenseReady = Boolean(txs.data && cardEntries.data)
  const clearFilters = () => { setWalletId(''); setKind('all'); setCategoryId(''); setSearch('') }
  const maxMonth = addMonths(currentMonth(), 12)

  return (
    <div>
      <h1 className="flex min-h-11 items-center pr-14 text-3xl font-semibold md:pr-0">Histórico</h1>

      <div className="mt-1 flex items-center justify-between gap-3 md:mt-4">
        <Button variant="ghost" className="-ml-3 px-3" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft className="size-5" aria-hidden />
        </Button>
        <p className="text-center font-display text-[clamp(1rem,5.2vw,1.25rem)] font-medium first-letter:uppercase" aria-live="polite">{monthLabel(month)}</p>
        <Button variant="ghost" className="-mr-3 px-3" aria-label="Próximo mês" disabled={month >= maxMonth} onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight className="size-5" aria-hidden />
        </Button>
      </div>

      {/* "—" enquanto falta dado: R$ 0,00 só quando é zero mesmo */}
      <div className="mt-1 grid grid-cols-2 gap-4 md:mt-4">
        <div>
          <p className="text-sm text-fog">Receitas</p>
          <p className={cn('font-display text-[clamp(1.125rem,6vw,1.5rem)] font-medium tabular-nums', txs.data && 'text-ledger')}>{txs.data ? formatCents(totals.income) : '—'}</p>
        </div>
        <div>
          <p className="text-sm text-fog">Despesas</p>
          <p className={cn('font-display text-[clamp(1.125rem,6vw,1.5rem)] font-medium tabular-nums', expenseReady && 'text-coral')}>{expenseReady ? formatCents(totals.expense) : '—'}</p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fog" aria-hidden />
          <input type="search" aria-label="Buscar lançamentos" placeholder="Buscar" className={cn(controlClass, 'pl-10')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button
          variant="secondary"
          className="px-4 sm:hidden"
          aria-expanded={showFilters}
          aria-controls={filtersId}
          onClick={() => setShowFilters((v) => !v)}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          Filtrar
          {activeFilters > 0 && (
            <>
              <span className="sr-only">, {activeFilters} {activeFilters === 1 ? 'ativo' : 'ativos'}</span>
              <span className="grid size-5 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-ink" aria-hidden>{activeFilters}</span>
            </>
          )}
        </Button>
      </div>

      {/* celular: abre com "Filtrar"; telas maiores: sempre à vista */}
      <div id={filtersId} className={cn('mt-2 flex-wrap items-center gap-2 sm:flex', showFilters ? 'flex' : 'hidden')}>
        <Select aria-label="Filtrar por carteira" className="flex-1 basis-40" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
          <option value="">Todas as carteiras</option>
          {(wallets.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por tipo" className="flex-1 basis-36" value={kind} onChange={(e) => setKind(e.target.value as KindFilter)}>
          <option value="all">Todos os tipos</option>
          <option value="income">Receitas</option>
          <option value="expense">Despesas</option>
          <option value="card">Cartão</option>
          <option value="transfer">Transferências</option>
        </Select>
        <Select aria-label="Filtrar por categoria" className="flex-1 basis-full sm:basis-40" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Todas as categorias</option>
          <option value="none">Sem categoria</option>
          {categoryGroups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ))}
        </Select>
        {activeFilters > 0 && days.length > 0 && <Button variant="ghost" className="px-3" onClick={clearFilters}>Limpar filtros</Button>}
      </div>

      {(txs.isPending || cardEntries.isPending) && <p className="mt-6 text-fog">Carregando…</p>}
      <LoadError queries={[txs, cardEntries, cards, wallets, categories, upcoming]} className="mt-4" />
      {cardEntries.data && cardEntries.data.length >= CARD_MONTH_LIMIT && (
        <div className="mt-6"><Notice tone="error">Este mês tem mais de {CARD_MONTH_LIMIT} parcelas de cartão. Algumas não aparecem aqui; veja as faturas em Cartões.</Notice></div>
      )}
      {txs.data && txs.data.length >= MONTH_LIMIT && (
        <div className="mt-6"><Notice tone="error">Este mês tem mais de {MONTH_LIMIT} lançamentos. Mostrando os mais recentes; use os filtros para refinar.</Notice></div>
      )}

      {unlinked.length > 0 && (
        <div className="mt-6 rounded-row border border-reef bg-harbor px-4 py-3 text-sm text-fog">
          <p>{unlinked.length === 1 ? 'Um cartão está' : `${unlinked.length} cartões estão`} sem conta vinculada. As compras só aparecem em “Todas as carteiras”.</p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {unlinked.map((c) => <Link key={c.id} to={`/cartoes/${c.id}`} className="inline-block min-h-6 font-medium text-accent hover:underline">Vincular {c.name}</Link>)}
          </p>
        </div>
      )}
      {filteredUpcoming.length > 0 && <div className="mt-1"><UpcomingNotice entries={filteredUpcoming} onOpenMonth={setMonth} /></div>}

      {txs.data && cardEntries.data && days.length === 0 && (
        <div className="mt-10 rounded-sheet border border-reef bg-harbor p-6 text-center">
          <p className="text-fog">{hasFilters ? 'Nada encontrado com esses filtros.' : 'Nenhum lançamento neste mês.'}</p>
          <div className="mt-4">
            {hasFilters ? (
              <Button variant="secondary" onClick={clearFilters}>Limpar filtros</Button>
            ) : (
              <Button onClick={() => openNew()}>Novo lançamento</Button>
            )}
          </div>
        </div>
      )}

      {days.map(([day, items], i) => (
        <section key={day} className={i === 0 ? 'mt-3' : 'mt-6'}>
          <h2 className="text-sm font-medium text-fog first-letter:uppercase">{dayLabel(day)}</h2>
          <ul className="mt-2 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {items.map((item) =>
              item.type === 'tx' ? (
                <TransactionRow key={item.t.id} transaction={item.t} walletName={walletName.get(item.t.walletId) ?? 'Carteira'} category={categoryById.get(item.t.categoryId ?? '')} onSelect={setSelected} />
              ) : (
                <CardEntryRow key={`card-${item.e.id}`} entry={item.e} cardName={cardName.get(item.e.cardId) ?? 'Cartão'} category={categoryById.get(item.e.categoryId ?? '')} />
              ),
            )}
          </ul>
        </section>
      ))}

      <EditTransactionSheet transaction={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
