import { cn } from '@/lib/cn'
import type { Category } from '@/types/domain'
import { colorTextOf, iconOf } from './catalog'

/** Ícone colorido da categoria. É decorativo: o nome sempre aparece ao lado. */
export function CategoryIcon({ category, className }: { category: Pick<Category, 'icon' | 'color'>; className?: string }) {
  const Icon = iconOf(category.icon)
  return <Icon className={cn('size-4 shrink-0', colorTextOf(category.color), className)} aria-hidden />
}

/** Nome da categoria com o ícone na mesma linha, para as listas de lançamentos. */
export function CategoryLabel({ category }: { category: Pick<Category, 'name' | 'icon' | 'color'> }) {
  return (
    <>
      <CategoryIcon category={category} className="-mt-0.5 mr-1 inline size-3.5" />
      {category.name}
    </>
  )
}
