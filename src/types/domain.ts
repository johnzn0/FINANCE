export type FamilyRole = 'admin' | 'member'
export type WalletKind = 'bank_account' | 'meal_voucher' | 'cash' | 'other'
export type WalletVisibility = 'private' | 'shared'

export interface Membership {
  familyId: string
  familyName: string
  role: FamilyRole
  canCreateSharedWallets: boolean
}

export interface FamilyMember {
  userId: string
  displayName: string
  role: FamilyRole
  canCreateSharedWallets: boolean
}

export interface Wallet {
  id: string
  familyId: string
  name: string
  kind: WalletKind
  visibility: WalletVisibility
  ownerId: string | null
  balanceCents: number
  /** Pode lançar nesta carteira (dona da privada, ou com permissão de edição/gerência na compartilhada). */
  canWrite: boolean
}

export type TransactionKind =
  | 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'investment_out' | 'investment_in'
  /** Pagamento de fatura de cartão: sai da carteira, mas é neutro no orçamento (as parcelas já contaram). */
  | 'card_payment'

export interface Category {
  id: string
  name: string
  kind: 'income' | 'expense'
  /** Chaves do catálogo em features/categories/catalog.ts. */
  icon: string
  color: string
  /** Preenchida só nas categorias padrão; não muda ao renomear. */
  systemKey: string | null
  createdBy: string | null
  archived: boolean
}

export interface Transaction {
  id: string
  walletId: string
  kind: TransactionKind
  amountCents: number
  description: string
  note: string | null
  categoryId: string | null
  /** Data do lançamento, AAAA-MM-DD (sem fuso). */
  occurredOn: string
  transferGroupId: string | null
  createdBy: string
}

// Investimentos -------------------------------------------------------------------------------
export type InvestmentCategory = 'stock' | 'fii' | 'etf' | 'cdb_rdb' | 'lci_lca' | 'treasury' | 'fund' | 'crypto' | 'other'
export type ValuationMode = 'unit_price' | 'total_value'
export type IndexKind = 'prefixed' | 'cdi' | 'ipca' | 'selic' | 'other'
export type MovementKind =
  | 'contribution' | 'buy' | 'redemption' | 'sell'
  | 'dividend' | 'jcp' | 'fii_yield' | 'fixed_income_interest' | 'amortization'
export type InvestmentPermission = 'view' | 'edit' | 'manage'

export interface Position {
  /** Decimal exato em texto ("12.50000000"). */
  quantity: string
  costBasisCents: number
  capitalInCents: number
  capitalOutCents: number
  amortizationCents: number
  realizedResultCents: number
  incomeReceivedCents: number
  movementsCount: number
  /** Preço médio em centavos, decimal exato em texto; nulo sem quantidade. */
  avgPriceCents: string | null
  /** Nulo quando ainda não há avaliação (o app não inventa preço). */
  marketValueCents: number | null
  valuationAsOf: string | null
}

export interface Investment {
  id: string
  familyId: string
  name: string
  ticker: string | null
  category: InvestmentCategory
  institution: string | null
  visibility: WalletVisibility
  ownerId: string | null
  holderId: string | null
  valuationMode: ValuationMode
  contractedRatePct: number | null
  indexKind: IndexKind | null
  maturityOn: string | null
  notes: string | null
  /** 1 ver · 2 editar · 3 gerenciar. */
  accessLevel: 1 | 2 | 3
  position: Position
}

export interface InvestmentMovement {
  id: string
  investmentId: string
  kind: MovementKind
  occurredOn: string
  quantity: string | null
  amountCents: number
  feesCents: number
  taxWithheldCents: number
  walletId: string | null
  note: string | null
}

export interface InvestmentMember {
  userId: string
  permission: InvestmentPermission
}

// Cartões de crédito ----------------------------------------------------------------------------
export type CardPermission = 'view' | 'edit' | 'manage'
export type CardPurchaseKind = 'purchase' | 'refund'
export type InvoiceStatus = 'open' | 'closed' | 'partially_paid' | 'paid' | 'overdue' | 'credit' | 'empty'

/** Tudo derivado no banco (view card_summaries); nada disto é gravado. */
export interface CardSummary {
  outstandingCents: number
  /** Nulo sem limite cadastrado; pode ser negativo (compra acima do limite é aceita). */
  availableCents: number | null
  /** Fatura aberta hoje: mês "AAAA-MM", datas e total (0 se ainda não há compras nela). */
  openMonth: string
  openClosingOn: string
  openDueOn: string
  openTotalCents: number
  /** Fatura mais antiga ainda com valor em aberto (pode ser a aberta). */
  nextDue: { month: string; dueOn: string; dueCents: number; status: InvoiceStatus } | null
}

export interface Card {
  id: string
  familyId: string
  name: string
  label: string | null
  closingDay: number
  dueDay: number
  limitCents: number | null
  visibility: WalletVisibility
  ownerId: string | null
  defaultWalletId: string | null
  archived: boolean
  /** 1 ver · 2 editar · 3 gerenciar. */
  accessLevel: 1 | 2 | 3
  summary: CardSummary
}

export interface CardInvoice {
  id: string
  cardId: string
  /** "AAAA-MM": mês do vencimento. */
  month: string
  closingOn: string
  dueOn: string
  totalCents: number
  chargesCents: number
  creditsCents: number
  paidCents: number
  dueCents: number
  status: InvoiceStatus
  isOverdue: boolean
  installmentsCount: number
}

/** Uma parcela (ou estorno) no mês da fatura: é assim que a compra vira despesa. */
export interface CardExpenseEntry {
  id: string
  purchaseId: string
  cardId: string
  kind: CardPurchaseKind
  description: string
  categoryId: string | null
  purchasedOn: string
  note: string | null
  number: number
  count: number
  /** Sempre positivo; estorno reduz a despesa. */
  amountCents: number
  invoiceId: string
  month: string
  /** Data em que a parcela conta: o vencimento da fatura. */
  entryOn: string
}

export interface CardPurchase {
  id: string
  cardId: string
  kind: CardPurchaseKind
  description: string
  categoryId: string | null
  purchasedOn: string
  totalCents: number
  installmentsCount: number
  firstInvoiceMonth: string
  note: string | null
  canceled: boolean
}

export interface CardPayment {
  id: string
  invoiceId: string
  walletId: string | null
  amountCents: number
  paidOn: string
  note: string | null
}

export interface PreviewInstallment {
  number: number
  amountCents: number
  month: string
  closingOn: string
  dueOn: string
}

export interface CardMember {
  userId: string
  permission: CardPermission
}

export type NotificationKind = 'invoice_closing' | 'invoice_due_soon' | 'invoice_due_today' | 'invoice_overdue' | 'invoice_overdue_week'

/** Aviso da central. Nome, valor e situação são os de agora; as datas são as do dia em que o aviso surgiu. */
export interface AppNotification {
  id: string
  kind: NotificationKind
  /** Dia em que o aviso surgiu. */
  noticeOn: string
  /** Fechamento (invoice_closing) ou vencimento (demais). */
  referenceOn: string
  unread: boolean
  cardId: string
  cardName: string
  /** Mês da fatura, "AAAA-MM". */
  month: string
  dueCents: number
  status: InvoiceStatus
}

export type DaysAhead = 1 | 3 | 5

export interface NotificationPreferences {
  invoiceClosing: boolean
  invoiceDue: boolean
  invoiceDueDays: DaysAhead
  invoiceOverdue: boolean
}
