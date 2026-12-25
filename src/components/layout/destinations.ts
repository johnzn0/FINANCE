import { CreditCard, TrendingUp, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

/**
 * Destinos que a pessoa pode pôr nas duas vagas da direita da barra inferior (celular).
 * Registro único: a barra, o menu do avatar e a tela de configuração leem daqui.
 * `enabled: false` tira o destino de todo lugar (nunca mostrar botão que leva a lugar nenhum).
 */
export interface Destination {
  to: string
  label: string
  /** Nome curto para a barra inferior, onde o completo encostaria nos vizinhos em telas estreitas. */
  short?: string
  icon: LucideIcon
  enabled: boolean
}

export const DESTINATIONS: readonly Destination[] = [
  { to: '/carteiras', label: 'Carteiras', icon: Wallet, enabled: true },
  { to: '/investimentos', label: 'Investimentos', short: 'Investir', icon: TrendingUp, enabled: true },
  { to: '/cartoes', label: 'Cartões', icon: CreditCard, enabled: true }, // módulo de cartão existe (rotas /cartoes)
]

export const enabledDestinations = (list: readonly Destination[] = DESTINATIONS) => list.filter((d) => d.enabled)
