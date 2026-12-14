import { CreditCard, TrendingUp, Wallet } from 'lucide-react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SLOTS, NAV_SLOTS_KEY, normalizeSlots, readNavSlots, resetNavSlotsCache, saveNavSlots, setSlot } from './navPrefs'

const noCards = [
  { to: '/carteiras', label: 'Carteiras', icon: Wallet, enabled: true },
  { to: '/investimentos', label: 'Investimentos', icon: TrendingUp, enabled: true },
  { to: '/cartoes', label: 'Cartões', icon: CreditCard, enabled: false },
]

beforeEach(() => {
  localStorage.clear()
  resetNavSlotsCache()
  vi.restoreAllMocks()
})

describe('navPrefs', () => {
  it('padrão: Carteiras e Investimentos', () => {
    expect(readNavSlots()).toEqual(['/carteiras', '/investimentos'])
    expect(DEFAULT_SLOTS).toEqual(['/carteiras', '/investimentos'])
  })

  it('grava e lê as vagas', () => {
    saveNavSlots(['/cartoes', '/carteiras'])
    expect(JSON.parse(localStorage.getItem(NAV_SLOTS_KEY)!)).toEqual(['/cartoes', '/carteiras'])
    expect(readNavSlots()).toEqual(['/cartoes', '/carteiras'])
  })

  it('leitura inválida cai no padrão: JSON quebrado, formato errado, destino inexistente, repetido', () => {
    for (const raw of ['{quebrado', '"x"', '["/carteiras"]', '["/carteiras","/nada"]', '["/carteiras","/carteiras"]', '[1,2]']) {
      localStorage.setItem(NAV_SLOTS_KEY, raw)
      expect(readNavSlots()).toEqual(DEFAULT_SLOTS)
    }
  })

  it('destino desabilitado cai no padrão', () => {
    expect(normalizeSlots(['/cartoes', '/carteiras'], noCards)).toEqual(['/carteiras', '/investimentos'])
  })

  it('escolher o destino que já está na outra vaga troca os dois', () => {
    expect(setSlot(['/carteiras', '/investimentos'], 0, '/investimentos')).toEqual(['/investimentos', '/carteiras'])
    expect(setSlot(['/carteiras', '/investimentos'], 1, '/cartoes')).toEqual(['/carteiras', '/cartoes'])
    expect(setSlot(['/carteiras', '/cartoes'], 1, '/carteiras')).toEqual(['/cartoes', '/carteiras'])
  })

  it('localStorage indisponível não quebra', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('SecurityError') })
    expect(readNavSlots()).toEqual(DEFAULT_SLOTS)
    expect(() => saveNavSlots(['/cartoes', '/carteiras'])).not.toThrow()
  })
})
