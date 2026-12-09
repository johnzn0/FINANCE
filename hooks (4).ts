import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthContext'
import { supabase } from '@/lib/supabase'

export function useProfile() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['profile', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('display_name').eq('id', user!.id).maybeSingle()
      if (error) throw error
      return { displayName: (data?.display_name as string | undefined) ?? '' }
    },
  })
}

export function useUpdateProfileName() {
  const { user } = useAuth()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase.from('profiles').update({ display_name: name }).eq('id', user!.id).select('id')
      if (error) throw error
      if (!data || data.length === 0) throw new Error('not_authenticated')
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profile'] }),
  })
}
