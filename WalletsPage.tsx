import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Notice'
import { useAuth } from '@/features/auth/AuthContext'
import { friendlyError } from '@/lib/errors'
import { CreateWalletDialog } from './CreateWalletDialog'
import { useWallets } from './hooks'
import { WalletRow } from './WalletRow'

export function WalletsPage() {
  const { user } = useAuth()
  const wallets = useWallets()
  const [creating, setCreating] = useState(false)

  const mine = wallets.data?.filter((w) => w.ownerId === user?.id) ?? []
  const shared = wallets.data?.filter((w) => w.visibility === 'shared') ?? []

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Carteiras</h1>
          <p className="mt-1 text-fog">Cada carteira tem saldo próprio, calculado a partir das movimentações.</p>
        </div>
        <Button onClick={() => setCreating(true)} className="shrink-0">
          <Plus className="size-4" aria-hidden />
          Nova
        </Button>
      </div>

      {wallets.isPending && <p className="mt-8 text-fog">Carregando…</p>}
      {wallets.isError && (
        <div className="mt-8">
          <Notice tone="error">{friendlyError(wallets.error)}</Notice>
        </div>
      )}

      {wallets.data && (
        <>
          <section className="mt-8">
            <h2 className="text-lg font-semibold">Minhas carteiras</h2>
            <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
              {mine.map((w) => (
                <WalletRow key={w.id} wallet={w} />
              ))}
            </ul>
          </section>
          {shared.length > 0 && (
            <section className="mt-8">
              <h2 className="text-lg font-semibold">Compartilhadas comigo</h2>
              <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
                {shared.map((w) => (
                  <WalletRow key={w.id} wallet={w} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <CreateWalletDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
