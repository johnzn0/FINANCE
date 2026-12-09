import { supabase } from '@/lib/supabase'
import type { Wallet, WalletKind, WalletVisibility } from '@/types/domain'

/** Carteiras que a RLS deixa esta pessoa ver, já com o saldo (derivado das movimentações no banco). */
export async function fetchWallets(userId: string): Promise<Wallet[]> {
  const [wallets, balances, memberships] = await Promise.all([
    supabase
      .from('wallets')
      .select('id, family_id, name, kind, visibility, owner_id')
      .is('archived_at', null)
      .order('created_at'),
    supabase.from('wallet_balances').select('wallet_id, balance_cents'),
    supabase.from('wallet_members').select('wallet_id, permission').eq('user_id', userId),
  ])
  if (wallets.error) throw wallets.error
  if (balances.error) throw balances.error
  if (memberships.error) throw memberships.error

  const balanceById = new Map<string, number>(
    (balances.data ?? []).map((b) => [b.wallet_id as string, Number(b.balance_cents)]),
  )
  const permissionById = new Map<string, string>(
    (memberships.data ?? []).map((m) => [m.wallet_id as string, m.permission as string]),
  )
  return (wallets.data ?? []).map((w) => ({
    id: w.id as string,
    familyId: w.family_id as string,
    name: w.name as string,
    kind: w.kind as WalletKind,
    visibility: w.visibility as WalletVisibility,
    ownerId: (w.owner_id as string | null) ?? null,
    balanceCents: balanceById.get(w.id as string) ?? 0,
    canWrite:
      (w.visibility === 'private' && w.owner_id === userId) ||
      ['edit', 'manage'].includes(permissionById.get(w.id as string) ?? ''),
  }))
}

export async function createWallet(input: {
  familyId: string
  name: string
  kind: WalletKind
  visibility: WalletVisibility
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_wallet', {
    p_family_id: input.familyId,
    p_name: input.name,
    p_kind: input.kind,
    p_visibility: input.visibility,
  })
  if (error) throw error
  return data as string
}
