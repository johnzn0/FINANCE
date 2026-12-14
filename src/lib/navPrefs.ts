import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import { DESTINATIONS, enabledDestinations } from '@/components/layout/destinations'
import type { Destination } from '@/components/layout/destinations'

/** As duas vagas da direita da barra inferior. Preferência por aparelho (localStorage). */
export type NavSlots = [string, string]

export const NAV_SLOTS_KEY = 'ao-finance:nav-slots'
export const NAV_SLOTS_EVENT = 'ao-finance:nav-slots-change'
export const DEFAULT_SLOTS: NavSlots = ['/carteiras', '/investimentos']

const slotsSchema = z.tuple([z.string(), z.string()])

/** Padrão válido para a lista dada (se um destino padrão estiver desligado, completa com os habilitados). */
function fallback(list: readonly Destination[]): NavSlots {
  const on = enabledDestinations(list).map((d) => d.to)
  const picked = [...DEFAULT_SLOTS.filter((to) => on.includes(to)), ...on.filter((to) => !(DEFAULT_SLOTS as readonly string[]).includes(to))]
  return [picked[0] ?? DEFAULT_SLOTS[0], picked[1] ?? DEFAULT_SLOTS[1]]
}

/** Valida: dois destinos habilitados e diferentes; senão, o padrão. */
export function normalizeSlots(value: unknown, list: readonly Destination[] = DESTINATIONS): NavSlots {
  const parsed = slotsSchema.safeParse(value)
  if (!parsed.success) return fallback(list)
  const on = new Set(enabledDestinations(list).map((d) => d.to))
  const [a, b] = parsed.data
  return on.has(a) && on.has(b) && a !== b ? [a, b] : fallback(list)
}

export function readNavSlots(list: readonly Destination[] = DESTINATIONS): NavSlots {
  try {
    const raw = localStorage.getItem(NAV_SLOTS_KEY)
    return normalizeSlots(raw == null ? null : JSON.parse(raw), list)
  } catch {
    return fallback(list)
  }
}

export function saveNavSlots(slots: NavSlots): void {
  try {
    localStorage.setItem(NAV_SLOTS_KEY, JSON.stringify(slots))
  } catch {
    // armazenamento indisponível: vale até fechar a página (o evento abaixo ainda atualiza a barra)
  }
  current = slots
  window.dispatchEvent(new Event(NAV_SLOTS_EVENT))
}

/** Escolhe um destino para uma vaga; se ele já estava na outra, as duas trocam de lugar. */
export function setSlot(slots: NavSlots, index: 0 | 1, to: string): NavSlots {
  const other = index === 0 ? 1 : 0
  const next: NavSlots = [...slots]
  if (slots[other] === to) next[other] = slots[index]
  next[index] = to
  return next
}

// Estado compartilhado: a barra e a tela de configuração leem o mesmo valor e atualizam juntas.
let current: NavSlots | null = null
function subscribe(cb: () => void) {
  const onChange = () => { current = null; cb() }
  const onStorage = (e: StorageEvent) => { if (e.key === NAV_SLOTS_KEY) onChange() }
  window.addEventListener(NAV_SLOTS_EVENT, cb)
  window.addEventListener('storage', onStorage) // outra aba do mesmo aparelho
  return () => {
    window.removeEventListener(NAV_SLOTS_EVENT, cb)
    window.removeEventListener('storage', onStorage)
  }
}
function snapshot(): NavSlots {
  if (!current) current = readNavSlots()
  return current
}

export function useNavSlots(): NavSlots {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_SLOTS)
}

/** Só para testes: esquece o valor em memória. */
export function resetNavSlotsCache() {
  current = null
}
