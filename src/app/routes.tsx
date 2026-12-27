import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { AccountPage } from '@/features/account/AccountPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { PublicOnly, RequireAuth, RequireFamily } from '@/features/auth/guards'
import { SignUpPage } from '@/features/auth/SignUpPage'
import { CardDetailPage } from '@/features/cards/CardDetailPage'
import { CardsPage } from '@/features/cards/CardsPage'
import { InvoicePage } from '@/features/cards/InvoicePage'
import { CategoriesPage } from '@/features/categories/CategoriesPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { InvestmentDetailPage } from '@/features/investments/InvestmentDetailPage'
import { InvestmentsPage } from '@/features/investments/InvestmentsPage'
import { FamilyPage } from '@/features/families/FamilyPage'
import { OnboardingPage } from '@/features/families/OnboardingPage'
import { NotificationSettingsPage } from '@/features/notifications/NotificationSettingsPage'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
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
      {/* Recuperação de senha: fora dos guardas. O link do e-mail cria uma sessão de recuperação; se
          estas rotas ficassem em PublicOnly, essa sessão mandaria a pessoa para o painel sem trocar a senha. */}
      <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
      <Route path="/redefinir-senha" element={<ResetPasswordPage />} />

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
            <Route path="/cartoes" element={<CardsPage />} />
            <Route path="/cartoes/:id" element={<CardDetailPage />} />
            <Route path="/cartoes/:id/faturas/:month" element={<InvoicePage />} />
            <Route path="/familia" element={<FamilyPage />} />
            <Route path="/conta" element={<AccountPage />} />
            <Route path="/conta/categorias" element={<CategoriesPage />} />
            <Route path="/conta/notificacoes" element={<NotificationSettingsPage />} />
            <Route path="/avisos" element={<NotificationsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  )
}
