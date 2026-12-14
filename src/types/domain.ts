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

export type TransactionKind = 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'investment_out' | 'investment_in'

export interface Category {
  id: string
  name: string
  kind: 'income' | 'expense'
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
