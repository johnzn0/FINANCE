import { supabase } from '@/lib/supabase'
import type { Category } from '@/types/domain'
import { sortCategories } from './labels'

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('id, name, kind, icon, color, system_key, created_by, archived_at')
  if (error) throw error
  return sortCategories((data ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    kind: c.kind as Category['kind'],
    icon: c.icon as string,
    color: c.color as string,
    systemKey: (c.system_key as string | null) ?? null,
    createdBy: (c.created_by as string | null) ?? null,
    archived: c.archived_at !== null,
  })))
}

export interface CategoryInput {
  name: string
  kind: Category['kind']
  icon: string
  color: string
}

export async function createCategory(input: CategoryInput & { requestId: string }): Promise<string> {
  const { data, error } = await supabase.rpc('create_category', {
    p_name: input.name, p_kind: input.kind, p_icon: input.icon, p_color: input.color, p_client_request_id: input.requestId,
  })
  if (error) throw error
  return data as string
}

export async function updateCategory(input: CategoryInput & { id: string }): Promise<void> {
  const { error } = await supabase.rpc('update_category', { p_id: input.id, p_name: input.name, p_kind: input.kind, p_icon: input.icon, p_color: input.color })
  if (error) throw error
}

export async function setCategoryArchived(input: { id: string; archived: boolean }): Promise<void> {
  const { error } = await supabase.rpc('set_category_archived', { p_id: input.id, p_archived: input.archived })
  if (error) throw error
}
