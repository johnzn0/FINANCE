import { cn } from '@/lib/cn'

/** Fila de opções dentro de uma janela: rola para o lado no celular; em telas maiores quebra linha. */
export const chipRowClass =
  '-mx-5 flex gap-2 overflow-x-auto scroll-px-5 px-5 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0'

export const chipClass = (active: boolean) =>
  cn(
    'relative inline-flex min-h-11 max-w-64 shrink-0 items-center gap-2 rounded-field border px-3 text-[0.95rem] font-medium transition-colors',
    active ? 'border-accent bg-tide ring-1 ring-inset ring-accent' : 'border-fog/75 hover:bg-tide/60',
  )
