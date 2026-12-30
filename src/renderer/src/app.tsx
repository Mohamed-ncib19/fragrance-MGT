import type { CSSProperties, ReactNode } from 'react'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import type { SessionUser } from '@shared/types'
import { isAllowed, type NavItem } from '@/lib/navigation'
import { appStateQuery, queryClient, sessionQuery, UserContext, useUser } from '@/lib/session'
import { ErrorState } from '@/components/feedback'
import { AppShell, PageFrame, SettingsFrame } from '@/components/layout/app-shell'
import { WindowBoundary } from '@/components/screen-boundary'
import { CartProvider } from '@/lib/cart'
import { AboutPage } from '@/pages/about'
import { AccountPage, FirstPasswordPage } from '@/pages/account'
import { AuditPage } from '@/pages/audit'
import { BackupsPage } from '@/pages/backups'
import { CashPage } from '@/pages/finance/cash'
import { FinancePage } from '@/pages/finance/finance'
import { ReportsPage } from '@/pages/finance/reports'
import { FeaturesPage } from '@/pages/features'
import { HomePage } from '@/pages/home'
import { LoginPage } from '@/pages/login'
import { RecoveryPage } from '@/pages/recovery'
import { RolesPage } from '@/pages/roles'
import { SettingsPage } from '@/pages/settings'
import { SetupPage } from '@/pages/setup'
import { BoutiquePage } from '@/pages/shop/boutique'
import { CustomersPage } from '@/pages/shop/customers'
import { LoyaltyPage } from '@/pages/shop/loyalty'
import { MovementsPage } from '@/pages/shop/movements'
import { PosPage } from '@/pages/shop/pos'
import { ProductsPage } from '@/pages/shop/products'
import { SalePage, SalesPage } from '@/pages/shop/sales'
import { StockPage } from '@/pages/shop/stock'
import { UsersPage } from '@/pages/users'

/** Convenience only: the real check happens in the main process. */
function Guard({ children, ...screen }: Pick<NavItem, 'permission' | 'feature'> & { children: ReactNode }) {
  return isAllowed(screen, useUser()) ? children : <Navigate to="/" replace />
}

/** Which part of the application is reachable: recovery, setup, login or inside. */
function Gate() {
  const state = useQuery(appStateQuery)
  const session = useQuery({ ...sessionQuery, enabled: state.data?.status === 'ready' })

  if (state.isError) return <ErrorState error={state.error} onRetry={() => void state.refetch()} />
  if (!state.data) return null
  if (state.data.status === 'fresh' || state.data.status === 'setup_in_progress') return <SetupPage draft={state.data.draft} />
  if (state.data.status !== 'ready') return <RecoveryPage state={state.data} />
  if (session.isError) return <ErrorState error={session.error} onRetry={() => void session.refetch()} />
  if (session.data === undefined) return null
  if (session.data === null) return <LoginPage state={state.data} />

  return <UserContext value={session.data}>{session.data.mustChangePassword ? <FirstPasswordPage /> : <Inside user={session.data} />}</UserContext>
}

function Inside({ user }: { user: SessionUser }) {
  return (
    // A new account starts on the home page, not on the previous person's screen.
    <HashRouter key={user.id}>
      <CartProvider>
        <Routes>
          <Route element={<AppShell />}>
            {/* These two fill the window, in two parts; every other screen scrolls. */}
            <Route path="vente" element={<Guard permission="sales.create"><PosPage /></Guard>} />
            <Route path="clients/:id?" element={<Guard permission="customers.view"><CustomersPage /></Guard>} />
            <Route element={<PageFrame />}>
              <Route index element={<HomePage />} />
              <Route path="ventes" element={<Guard permission="sales.view"><SalesPage /></Guard>} />
              <Route path="ventes/:id" element={<Guard permission="sales.view"><SalePage /></Guard>} />
              <Route path="boutique" element={<Guard permission="products.view" feature="boutique"><BoutiquePage /></Guard>} />
              <Route path="parfums" element={<Guard permission="products.view"><ProductsPage /></Guard>} />
              <Route path="stock" element={<Guard permission="stock.view" feature="supplies"><StockPage /></Guard>} />
              <Route path="stock/mouvements" element={<Guard permission="stock.view"><MovementsPage /></Guard>} />
              <Route path="fidelite" element={<Guard permission="customers.view" feature="loyalty"><LoyaltyPage /></Guard>} />
              <Route path="caisse" element={<Guard permission={['cash.manage', 'finance.view']} feature="cash"><CashPage /></Guard>} />
              <Route path="finances" element={<Guard permission="finance.view" feature="finance"><FinancePage /></Guard>} />
              <Route path="rapports" element={<Guard permission="reports.view"><ReportsPage /></Guard>} />
              <Route element={<SettingsFrame />}>
                <Route path="fonctions" element={<Guard permission="settings.manage"><FeaturesPage /></Guard>} />
                <Route path="utilisateurs" element={<Guard permission="users.manage"><UsersPage /></Guard>} />
                <Route path="roles" element={<Guard permission="users.manage"><RolesPage /></Guard>} />
                <Route path="activite" element={<Guard permission="audit.view"><AuditPage /></Guard>} />
                <Route path="sauvegardes" element={<Guard permission="backups.manage"><BackupsPage /></Guard>} />
                <Route path="parametres" element={<Guard permission="settings.manage"><SettingsPage /></Guard>} />
                <Route path="a-propos" element={<AboutPage />} />
              </Route>
              <Route path="compte" element={<AccountPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
      </CartProvider>
    </HashRouter>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WindowBoundary><Gate /></WindowBoundary>
      <Toaster
        // Beside the menu: the right side holds the buttons of the side panels.
        position="bottom-left"
        // One at a time: a pile hides the screen behind it.
        visibleToasts={1}
        offset={{ left: 'var(--toast-left)', bottom: '1.5rem' }}
        style={{
          '--normal-bg': 'var(--card)', '--normal-text': 'var(--card-foreground)', '--normal-border': 'var(--border)',
          fontFamily: 'var(--font-sans)'
        } as CSSProperties}
      />
    </QueryClientProvider>
  )
}
