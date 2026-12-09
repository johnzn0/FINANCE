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

export type TransactionKind = 'income' | 'expense' | 'transfer_in' | 'transfer_out'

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
