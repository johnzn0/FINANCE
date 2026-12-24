import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createCategory, setCategoryArchived, updateCategory } from './api'

// A leitura fica em `useCategories` (features/transactions/hooks), usada por lançamentos, cartões e painel.
function useRefresh() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['categories'] })
}

export function useCreateCategory() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: createCategory, onSuccess: refresh })
}

export function useUpdateCategory() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: updateCategory, onSuccess: refresh })
}

export function useSetCategoryArchived() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: setCategoryArchived, onSuccess: refresh })
}
