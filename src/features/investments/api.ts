import { supabase } from '@/lib/supabase'
import type {
  IndexKind, Investment, InvestmentCategory, InvestmentMember, InvestmentMovement, InvestmentPermission,
  MovementKind, ValuationMode, WalletVisibility,
} from '@/types/domain'

const LEVEL: Record<InvestmentPermission, 1 | 2 | 3> = { view: 1, edit: 2, manage: 3 }

/**
 * Investimentos que a RLS deixa esta pessoa ver, com a posição calculada no banco.
 * Quantidades e preço médio chegam como texto (`::text`) para não perder casas decimais.
 */
export async function fetchInvestments(userId: string): Promise<Investment[]> {
  const [inv, pos, mem] = await Promise.all([
    supabase
      .from('investments')
      .select('id, family_id, name, ticker, category, institution, visibility, owner_id, holder_id, valuation_mode, contracted_rate_pct, index_kind, maturity_on, notes')
      .is('archived_at', null)
      .order('name'),
    supabase
      .from('investment_positions')
      .select('investment_id, quantity::text, cost_basis_cents, capital_in_cents, capital_out_cents, amortization_cents, realized_result_cents, income_received_cents, movements_count, avg_price_cents::text, valuation_as_of, market_value_cents'),
    supabase.from('investment_members').select('investment_id, permission').eq('user_id', userId),
  ])
  if (inv.error) throw inv.error
  if (pos.error) throw pos.error
  if (mem.error) throw mem.error

  const positions = new Map((pos.data ?? []).map((p) => [p.investment_id as string, p]))
  const levels = new Map((mem.data ?? []).map((m) => [m.investment_id as string, LEVEL[m.permission as InvestmentPermission]]))

  return (inv.data ?? []).map((i) => {
    const p = positions.get(i.id as string)
    const owner = i.visibility === 'private' && i.owner_id === userId
    return {
      id: i.id as string,
      familyId: i.family_id as string,
      name: i.name as string,
      ticker: (i.ticker as string | null) ?? null,
      category: i.category as InvestmentCategory,
      institution: (i.institution as string | null) ?? null,
      visibility: i.visibility as WalletVisibility,
      ownerId: (i.owner_id as string | null) ?? null,
      holderId: (i.holder_id as string | null) ?? null,
      valuationMode: i.valuation_mode as ValuationMode,
      contractedRatePct: i.contracted_rate_pct == null ? null : Number(i.contracted_rate_pct),
      indexKind: (i.index_kind as IndexKind | null) ?? null,
      maturityOn: (i.maturity_on as string | null) ?? null,
      notes: (i.notes as string | null) ?? null,
      accessLevel: owner ? 3 : (levels.get(i.id as string) ?? 1),
      position: {
        quantity: String(p?.quantity ?? '0'),
        costBasisCents: Number(p?.cost_basis_cents ?? 0),
        capitalInCents: Number(p?.capital_in_cents ?? 0),
        capitalOutCents: Number(p?.capital_out_cents ?? 0),
        amortizationCents: Number(p?.amortization_cents ?? 0),
        realizedResultCents: Number(p?.realized_result_cents ?? 0),
        incomeReceivedCents: Number(p?.income_received_cents ?? 0),
        movementsCount: Number(p?.movements_count ?? 0),
        avgPriceCents: p?.avg_price_cents == null ? null : String(p.avg_price_cents),
        marketValueCents: p?.market_value_cents == null ? null : Number(p.market_value_cents),
        valuationAsOf: (p?.valuation_as_of as string | null) ?? null,
      },
    }
  })
}

export async function fetchMovements(investmentId: string): Promise<InvestmentMovement[]> {
  const { data, error } = await supabase
    .from('investment_movements')
    .select('id, investment_id, kind, occurred_on, quantity::text, amount_cents, fees_cents, tax_withheld_cents, wallet_id, note')
    .eq('investment_id', investmentId)
    .order('occurred_on', { ascending: false })
    .order('created_at', { ascending: false })
    .range(0, 999)
  if (error) throw error
  return (data ?? []).map((m) => ({
    id: m.id as string,
    investmentId: m.investment_id as string,
    kind: m.kind as MovementKind,
    occurredOn: m.occurred_on as string,
    quantity: m.quantity == null ? null : String(m.quantity),
    amountCents: Number(m.amount_cents),
    feesCents: Number(m.fees_cents),
    taxWithheldCents: Number(m.tax_withheld_cents),
    walletId: (m.wallet_id as string | null) ?? null,
    note: (m.note as string | null) ?? null,
  }))
}

export async function fetchInvestmentMembers(investmentId: string): Promise<InvestmentMember[]> {
  const { data, error } = await supabase
    .from('investment_members')
    .select('user_id, permission')
    .eq('investment_id', investmentId)
  if (error) throw error
  return (data ?? []).map((m) => ({ userId: m.user_id as string, permission: m.permission as InvestmentPermission }))
}

export interface NewInvestment {
  name: string
  category: InvestmentCategory
  visibility: WalletVisibility
  valuationMode: ValuationMode
  ticker: string | null
  institution: string | null
  holderId: string | null
  contractedRatePct: number | null
  indexKind: IndexKind | null
  maturityOn: string | null
  notes: string | null
}

export async function createInvestment(input: NewInvestment): Promise<string> {
  const { data, error } = await supabase.rpc('create_investment', {
    p_name: input.name,
    p_category: input.category,
    p_visibility: input.visibility,
    p_valuation_mode: input.valuationMode,
    p_ticker: input.ticker,
    p_institution: input.institution,
    p_holder_id: input.holderId,
    p_contracted_rate_pct: input.contractedRatePct,
    p_index_kind: input.indexKind,
    p_maturity_on: input.maturityOn,
    p_notes: input.notes,
  })
  if (error) throw error
  return data as string
}

export interface InvestmentChanges {
  id: string
  name: string
  ticker: string | null
  institution: string | null
  holderId: string | null
  contractedRatePct: number | null
  indexKind: IndexKind | null
  maturityOn: string | null
  notes: string | null
}

export async function updateInvestment(input: InvestmentChanges): Promise<void> {
  const { error } = await supabase.rpc('update_investment', {
    p_id: input.id,
    p_name: input.name,
    p_ticker: input.ticker,
    p_institution: input.institution,
    p_holder_id: input.holderId,
    p_contracted_rate_pct: input.contractedRatePct,
    p_index_kind: input.indexKind,
    p_maturity_on: input.maturityOn,
    p_notes: input.notes,
  })
  if (error) throw error
}

export async function archiveInvestment(id: string): Promise<void> {
  const { error } = await supabase.rpc('archive_investment', { p_id: id })
  if (error) throw error
}

export interface NewMovement {
  investmentId: string
  kind: MovementKind
  occurredOn: string
  amountCents: number
  /** Decimal exato em texto ("10.50000000"). */
  quantity: string | null
  feesCents: number
  taxWithheldCents: number
  walletId: string | null
  note: string | null
  requestId: string
}

export async function recordMovement(input: NewMovement): Promise<string> {
  const { data, error } = await supabase.rpc('record_investment_movement', {
    p_investment_id: input.investmentId,
    p_kind: input.kind,
    p_occurred_on: input.occurredOn,
    p_amount_cents: input.amountCents,
    p_quantity: input.quantity,
    p_fees_cents: input.feesCents,
    p_tax_withheld_cents: input.taxWithheldCents,
    p_wallet_id: input.walletId,
    p_note: input.note,
    p_client_request_id: input.requestId,
  })
  if (error) throw error
  return data as string
}

export interface MovementChanges {
  id: string
  occurredOn: string
  amountCents: number
  quantity: string | null
  feesCents: number
  taxWithheldCents: number
  note: string | null
}

export async function updateMovement(input: MovementChanges): Promise<void> {
  const { error } = await supabase.rpc('update_investment_movement', {
    p_id: input.id,
    p_occurred_on: input.occurredOn,
    p_amount_cents: input.amountCents,
    p_quantity: input.quantity,
    p_fees_cents: input.feesCents,
    p_tax_withheld_cents: input.taxWithheldCents,
    p_note: input.note,
  })
  if (error) throw error
}

export async function deleteMovement(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_investment_movement', { p_id: id })
  if (error) throw error
}

export interface NewValuation {
  investmentId: string
  asOf: string
  /** Centavos por unidade, decimal exato em texto; só no modo por quantidade. */
  unitPriceCents: string | null
  /** Valor total em centavos; só no modo por valor. */
  totalValueCents: number | null
}

export async function recordValuation(input: NewValuation): Promise<void> {
  const { error } = await supabase.rpc('record_investment_valuation', {
    p_investment_id: input.investmentId,
    p_as_of: input.asOf,
    p_unit_price_cents: input.unitPriceCents,
    p_total_value_cents: input.totalValueCents,
  })
  if (error) throw error
}

export async function setMember(investmentId: string, userId: string, permission: InvestmentPermission): Promise<void> {
  const { error } = await supabase.rpc('set_investment_member', { p_investment_id: investmentId, p_user_id: userId, p_permission: permission })
  if (error) throw error
}

export async function removeMember(investmentId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_investment_member', { p_investment_id: investmentId, p_user_id: userId })
  if (error) throw error
}
