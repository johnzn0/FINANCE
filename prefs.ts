/** Conveniências por aparelho (nunca dados financeiros). Falhas de armazenamento são ignoradas. */
const LAST_WALLET = 'ao-finance:last-wallet'

export function readLastWallet(): string | null {
  try {
    return localStorage.getItem(LAST_WALLET)
  } catch {
    return null
  }
}

export function saveLastWallet(id: string): void {
  try {
    localStorage.setItem(LAST_WALLET, id)
  } catch {
    /* sem armazenamento disponível: segue sem lembrar */
  }
}
