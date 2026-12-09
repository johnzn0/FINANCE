import { monthBounds } from '@/lib/dates'
import { supabase } from '@/lib/supabase'
import type { Category, Transaction, TransactionKind } from '@/types/domain'

/** Um mês de lançamentos de uma família cabe com folga; acima disso avisamos a pessoa. */
export const MONTH_LIMIT = 1000

export async function fetchMonthTransactions(month: string): Promise<Transaction[]> {
  const { from, to } = monthBounds(month)
  const { data, error } = await supabase
    .from('transactions')
    .select('id, wallet_id, kind, amount_cents, description, note, category_id, occurred_on, transfer_group_id, created_by')
    .gte('occurred_on', from)
    .lt('occurred_on', to)
    .order('occurred_on', { ascending: false })
    .order('created_at', { ascending: false })
    .range(0, MONTH_LIMIT - 1)
  if (error) throw error
  return (data ?? []).map((r) => ({
    id: r.id as string,
    walletId: r.wallet_id as string,
    kind: r.kind as TransactionKind,
    amountCents: Number(r.amount_cents),
    description: r.description as string,
    note: (r.note as string | null) ?? null,
    categoryId: (r.category_id as string | null) ?? null,
    occurredOn: r.occurred_on as string,
    transferGroupId: (r.transfer_group_id as string | null) ?? null,
    createdBy: r.created_by as string,
  }))
}

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('id, name, kind').order('name')
  if (error) throw error
  return (data ?? []).map((c) => ({ id: c.id as string, name: c.name as string, kind: c.kind as Category['kind'] }))
}

export interface NewTransaction {
  walletId: string
  kind: 'income' | 'expense'
  amountCents: number
  description: string
  occurredOn: string
  categoryId: string | null
  note: string | null
  requestId: string
}

export async function createTransaction(input: NewTransaction): Promise<string> {
  const { data, error } = await supabase.rpc('create_transaction', {
    p_wallet_id: input.walletId,
    p_kind: input.kind,
    p_amount_cents: input.amountCents,
    p_description: input.description,
    p_occurred_on: input.occurredOn,
    p_category_id: input.categoryId,
    p_note: input.note,
    p_client_request_id: input.requestId,
  })
  if (error) throw error
  return data as string
}

export interface TransactionChanges {
  id: string
  amountCents: number
  description: string
  occurredOn: string
  categoryId: string | null
  note: string | null
}

export async function updateTransaction(input: TransactionChanges): Promise<void> {
  const { error } = await supabase.rpc('update_transaction', {
    p_id: input.id,
    p_amount_cents: input.amountCents,
    p_description: input.description,
    p_occurred_on: input.occurredOn,
    p_category_id: input.categoryId,
    p_note: input.note,
  })
  if (error) throw error
}

export async function deleteTransaction(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_transaction', { p_id: id })
  if (error) throw error
}

export interface NewTransfer {
  fromWalletId: string
  toWalletId: string
  amountCents: number
  occurredOn: string
  note: string | null
  requestId: string
}

export async function createTransfer(input: NewTransfer): Promise<string> {
  const { data, error } = await supabase.rpc('create_transfer', {
    p_from_wallet_id: input.fromWalletId,
    p_to_wallet_id: input.toWalletId,
    p_amount_cents: input.amountCents,
    p_occurred_on: input.occurredOn,
    p_note: input.note,
    p_client_request_id: input.requestId,
  })
  if (error) throw error
  return data as string
}
