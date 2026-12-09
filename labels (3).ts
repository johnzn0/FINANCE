import type { Wallet, WalletKind } from '@/types/domain'

export const kindLabel: Record<WalletKind, string> = {
  bank_account: 'Conta bancária',
  meal_voucher: 'Vale-alimentação',
  cash: 'Dinheiro em espécie',
  other: 'Outra',
}

/** Cada tipo tem uma cor que aparece na faixa do painel e na lateral da linha da carteira. */
export const kindColor: Record<WalletKind, string> = {
  bank_account: 'var(--color-ledger)',
  meal_voucher: 'var(--color-sky)',
  cash: 'var(--color-sand)',
  other: 'var(--color-fog)',
}

export const visibilityLabel = (w: Pick<Wallet, 'visibility'>) => (w.visibility === 'private' ? 'Só você' : 'Compartilhada')
