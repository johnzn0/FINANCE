import { describe, expect, it } from 'vitest'
import type { Category } from '@/types/domain'
import { readMigrationSeeds } from './testSeeds'
import { categoryColors, categoryIcons, isKnownIcon } from './catalog'
import { selectableCategories, sortCategories } from './labels'

const cat = (over: Partial<Category>): Category => ({
  id: 'x', name: 'X', kind: 'expense', icon: 'tag', color: 'slate', systemKey: null, createdBy: 'u1', archived: false, ...over,
})

describe('categorias: opções e ordem', () => {
  it('ordena em português (acentos junto da letra) com "Outros" no fim', () => {
    const list = [cat({ name: 'Outros', systemKey: 'expense.outros' }), cat({ name: 'Viagem' }), cat({ name: 'Água e luz' }), cat({ name: 'Mercado' })]
    expect(sortCategories(list).map((c) => c.name)).toEqual(['Água e luz', 'Mercado', 'Viagem', 'Outros'])
  })

  it('formulários só oferecem ativas do tipo certo; a atual continua na lista mesmo arquivada', () => {
    const list = [cat({ id: 'a', name: 'A' }), cat({ id: 'b', name: 'B', archived: true }), cat({ id: 'c', name: 'C', kind: 'income' })]
    expect(selectableCategories(list, 'expense').map((c) => c.id)).toEqual(['a'])
    expect(selectableCategories(list, 'expense', 'b').map((c) => c.id)).toEqual(['a', 'b'])
    expect(selectableCategories(list, 'income').map((c) => c.id)).toEqual(['c'])
  })
})

describe('catálogo de ícones e cores', () => {
  it('todo ícone e toda cor usados nas padrão (migração 17) existem no app', () => {
    const seeds = readMigrationSeeds()
    expect(seeds.length).toBeGreaterThanOrEqual(30)
    for (const s of seeds) {
      expect(isKnownIcon(s.icon), s.icon).toBe(true)
      expect(Object.keys(categoryColors)).toContain(s.color)
    }
  })

  it('as cores não incluem verde nem vermelho (reservados ao dinheiro) e todo ícone tem nome em português', () => {
    expect(Object.keys(categoryColors)).toEqual(['blue', 'cyan', 'indigo', 'violet', 'pink', 'amber', 'brown', 'slate'])
    expect(categoryIcons.every((i) => i.label.length > 1)).toBe(true)
    expect(new Set(categoryIcons.map((i) => i.label)).size).toBe(categoryIcons.length)
  })
})
