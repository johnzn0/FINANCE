import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { AccountPage } from '@/features/account/AccountPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { PublicOnly, RequireAuth, RequireFamily } from '@/features/auth/guards'
import { SignUpPage } from '@/features/auth/SignUpPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { InvestmentDetailPage } from '@/features/investments/InvestmentDetailPage'
import { InvestmentsPage } from '@/features/investments/InvestmentsPage'
import { FamilyPage } from '@/features/families/FamilyPage'
import { OnboardingPage } from '@/features/families/OnboardingPage'
import { HistoryPage } from '@/features/transactions/HistoryPage'
import { WalletsPage } from '@/features/wallets/WalletsPage'

/** Ao trocar de tela, volta ao topo (sem isso a nova tela abre na posição de rolagem da anterior). */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export function AppRoutes() {
  return (
    <>
      <ScrollToTop />
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/entrar" element={<LoginPage />} />
        <Route path="/cadastro" element={<SignUpPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route path="/boas-vindas" element={<OnboardingPage />} />
        <Route element={<RequireFamily />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="/historico" element={<HistoryPage />} />
            <Route path="/carteiras" element={<WalletsPage />} />
            <Route path="/investimentos" element={<InvestmentsPage />} />
            <Route path="/investimentos/:id" element={<InvestmentDetailPage />} />
            <Route path="/familia" element={<FamilyPage />} />
            <Route path="/conta" element={<AccountPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  )
}
