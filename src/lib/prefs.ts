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

const LAST_INVEST_WALLET = 'ao-finance:last-invest-wallet'

export function readLastInvestWallet(): string | null {
  try {
    return localStorage.getItem(LAST_INVEST_WALLET)
  } catch {
    return null
  }
}

/** Passar null lembra "não lançar em carteira". */
export function saveLastInvestWallet(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_INVEST_WALLET, id)
    else localStorage.removeItem(LAST_INVEST_WALLET)
  } catch {
    /* sem armazenamento disponível: segue sem lembrar */
  }
}
