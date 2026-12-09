import { Loader2 } from 'lucide-react'

export function Splash({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div role="status" className="grid min-h-dvh place-items-center text-fog">
      <span className="inline-flex items-center gap-3">
        <Loader2 className="size-5 animate-spin" aria-hidden />
        {label}
      </span>
    </div>
  )
}
