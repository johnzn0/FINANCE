import { friendlyError } from '@/lib/errors'
import { Button } from './Button'

interface QueryLike {
  isError: boolean
  error: unknown
  isFetching: boolean
  refetch: () => unknown
}

/**
 * Falha ao carregar: um aviso só, mesmo que várias consultas tenham caído pelo mesmo motivo
 * (motivos diferentes aparecem todos), e um botão que busca de novo apenas o que falhou.
 */
export function LoadError({ queries, className }: { queries: readonly QueryLike[]; className?: string }) {
  const failed = queries.filter((q) => q.isError)
  if (failed.length === 0) return null
  const reasons = [...new Set(failed.map((q) => friendlyError(q.error)))]
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-row border border-coral/40 bg-coral/8 px-4 py-3">
        <div role="alert" className="min-w-0 flex-1 basis-56 space-y-1 text-sm text-coral">
          {reasons.map((r) => <p key={r}>{r}</p>)}
        </div>
        <Button variant="secondary" loading={failed.some((q) => q.isFetching)} onClick={() => failed.forEach((q) => void q.refetch())}>
          Tentar de novo
        </Button>
      </div>
    </div>
  )
}
