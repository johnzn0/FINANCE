import { Navigate, Outlet, useLocation } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Splash } from '@/components/ui/Splash'
import { useMembership } from '@/features/families/hooks'
import { useAuth } from './AuthContext'

/** Telas de entrar/cadastrar: quem já está logado vai direto para o app. */
export function PublicOnly() {
  const { session, loading } = useAuth()
  if (loading) return <Splash />
  if (session) return <Navigate to="/" replace />
  return <Outlet />
}

/** Tudo que precisa de login. Guarda de onde a pessoa veio para voltar depois do login. */
export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Splash />
  if (!session) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** Quem ainda não tem núcleo familiar precisa criar um (ou entrar com convite) antes de usar o app. */
export function RequireFamily() {
  const membership = useMembership()
  if (membership.isPending) return <Splash />
  if (membership.isError) {
    return (
      <div role="alert" className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="space-y-4">
          <p className="text-fog">Não foi possível carregar seus dados.</p>
          <Button variant="secondary" onClick={() => void membership.refetch()}>
            Tentar de novo
          </Button>
        </div>
      </div>
    )
  }
  if (!membership.data) return <Navigate to="/boas-vindas" replace />
  return <Outlet />
}
