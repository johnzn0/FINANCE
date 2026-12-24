import type { Category } from '@/types/domain'

const isOther = (c: Category) => c.systemKey === 'expense.outros' || c.systemKey === 'income.outros'

/** Ordem alfabética em português (Á junto do A), com "Outros" no fim. */
export const sortCategories = (list: Category[]) =>
  [...list].sort((a, b) => Number(isOther(a)) - Number(isOther(b)) || a.name.localeCompare(b.name, 'pt-BR'))

/** Categorias que um formulário oferece: ativas do tipo; a que já está em uso continua, mesmo arquivada. */
export const selectableCategories = (list: Category[], kind: Category['kind'], currentId?: string | null) =>
  list.filter((c) => c.kind === kind && (!c.archived || c.id === currentId))

/** O app lança os proventos de investimentos nesta categoria: ela não pode ser arquivada. */
export const isInSystemUse = (c: Pick<Category, 'systemKey'>) => c.systemKey === 'income.rendimentos'

/** Padrão: só o administrador do núcleo. Própria: quem criou ou o administrador. O banco confere de novo. */
export const canEditCategory = (c: Pick<Category, 'createdBy'>, userId: string | undefined, isAdmin: boolean) =>
  isAdmin || (c.createdBy !== null && c.createdBy === userId)
