import { supabase } from '@/lib/supabase'
import type { FamilyMember, FamilyRole, Membership } from '@/types/domain'

/** Embeds do PostgREST chegam como objeto (muitos-para-um); tratamos array por segurança. */
function one<T>(value: T | T[] | null | undefined): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null
}

export async function fetchMembership(userId: string): Promise<Membership | null> {
  const { data, error } = await supabase
    .from('family_members')
    .select('family_id, role, can_create_shared_wallets, families(name)')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const family = one<{ name: string }>(data.families)
  return {
    familyId: data.family_id as string,
    familyName: family?.name ?? '',
    role: data.role as FamilyRole,
    canCreateSharedWallets: Boolean(data.can_create_shared_wallets),
  }
}

export async function createFamily(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_family', { p_name: name })
  if (error) throw error
  return data as string
}

export async function acceptInvite(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('accept_family_invite', { p_code: code })
  if (error) throw error
  return data as string
}

export async function createInvite(familyId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_family_invite', { p_family_id: familyId })
  if (error) throw error
  return data as string
}

export async function fetchMembers(familyId: string): Promise<FamilyMember[]> {
  const { data, error } = await supabase
    .from('family_members')
    .select('user_id, role, can_create_shared_wallets, joined_at, profiles(display_name)')
    .eq('family_id', familyId)
    .order('joined_at')
  if (error) throw error
  return (data ?? []).map((row) => ({
    userId: row.user_id as string,
    displayName: one<{ display_name: string }>(row.profiles)?.display_name ?? 'Integrante',
    role: row.role as FamilyRole,
    canCreateSharedWallets: Boolean(row.can_create_shared_wallets),
  }))
}

export async function setCanCreateSharedWallets(familyId: string, userId: string, value: boolean): Promise<void> {
  const { data, error } = await supabase
    .from('family_members')
    .update({ can_create_shared_wallets: value })
    .eq('family_id', familyId)
    .eq('user_id', userId)
    .select('user_id')
  if (error) throw error
  // A RLS não gera erro quando nega: simplesmente não altera nenhuma linha.
  if (!data || data.length === 0) throw new Error('not_family_admin')
}
