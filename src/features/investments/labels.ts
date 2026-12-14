import type { Investment, InvestmentCategory, InvestmentPermission, IndexKind, MovementKind, ValuationMode } from '@/types/domain'

export const categoryLabel: Record<InvestmentCategory, string> = {
  stock: 'Ação',
  fii: 'Fundo imobiliário (FII)',
  etf: 'ETF',
  cdb_rdb: 'CDB / RDB',
  lci_lca: 'LCI / LCA',
  treasury: 'Tesouro Direto',
  fund: 'Fundo de investimento',
  crypto: 'Criptomoeda',
  other: 'Outro',
}

export const categoryOrder: InvestmentCategory[] = ['stock', 'fii', 'etf', 'cdb_rdb', 'lci_lca', 'treasury', 'fund', 'crypto', 'other']

export const indexLabel: Record<IndexKind, string> = {
  prefixed: 'Prefixado',
  cdi: '% do CDI',
  ipca: 'IPCA +',
  selic: 'Selic +',
  other: 'Outro',
}

export const permissionLabel: Record<InvestmentPermission, string> = {
  view: 'Só ver',
  edit: 'Pode lançar',
  manage: 'Gerencia',
}

export const movementLabel: Record<MovementKind, string> = {
  buy: 'Compra',
  sell: 'Venda',
  contribution: 'Aporte',
  redemption: 'Resgate',
  dividend: 'Dividendos',
  jcp: 'JCP',
  fii_yield: 'Rendimento de FII',
  fixed_income_interest: 'Juros / rendimento',
  amortization: 'Amortização',
}

/** Ações, FIIs, ETFs e cripto são controlados por quantidade × preço; renda fixa por valor. */
export const defaultMode = (c: InvestmentCategory): ValuationMode =>
  c === 'stock' || c === 'fii' || c === 'etf' || c === 'crypto' ? 'unit_price' : 'total_value'

/** Só nestas categorias o modo de controle pode ser escolhido. */
export const modeIsChoosable = (c: InvestmentCategory) => c === 'treasury' || c === 'fund' || c === 'other'

export const usesTicker = (c: InvestmentCategory) => c !== 'cdb_rdb' && c !== 'lci_lca'
export const tickerRequired = (c: InvestmentCategory) => c === 'stock' || c === 'fii' || c === 'etf' || c === 'crypto'
export const isFixedIncome = (c: InvestmentCategory) => c === 'cdb_rdb' || c === 'lci_lca' || c === 'treasury'

export const isIncomeKind = (k: MovementKind) => k === 'dividend' || k === 'jcp' || k === 'fii_yield' || k === 'fixed_income_interest'
export const isPositionKind = (k: MovementKind) => k === 'buy' || k === 'sell' || k === 'contribution' || k === 'redemption'
/** Movimentos em que o dinheiro SAI da carteira para o investimento. */
export const isCapitalIn = (k: MovementKind) => k === 'buy' || k === 'contribution'

/** Tipos de movimento que fazem sentido para a categoria e o modo (não oferecemos o que não se aplica). */
export function movementKindsFor(category: InvestmentCategory, mode: ValuationMode): MovementKind[] {
  const inOut: MovementKind[] = mode === 'unit_price' ? ['buy', 'sell'] : ['contribution', 'redemption']
  switch (category) {
    case 'stock': return [...inOut, 'dividend', 'jcp']
    case 'fii': return [...inOut, 'fii_yield', 'amortization']
    case 'etf': return [...inOut, 'dividend']
    case 'crypto': return inOut
    case 'cdb_rdb':
    case 'lci_lca':
    case 'treasury': return [...inOut, 'fixed_income_interest']
    case 'fund': return [...inOut, 'dividend', 'amortization']
    default: return [...inOut, 'dividend', 'fixed_income_interest', 'amortization']
  }
}

export const canWrite = (i: Pick<Investment, 'accessLevel'>) => i.accessLevel >= 2
export const canManage = (i: Pick<Investment, 'accessLevel'>) => i.accessLevel >= 3
