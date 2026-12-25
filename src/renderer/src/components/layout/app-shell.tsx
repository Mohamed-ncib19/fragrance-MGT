import { useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import {
  ArrowDownToLine, Banknote, Boxes, ChartColumn, Contact, DatabaseBackup, Gift, Home, Info, KeyRound, LogOut, ReceiptText, ScrollText, Settings, ShieldCheck, ShoppingBag,
  SprayCan, Users, Wallet,
  type LucideIcon
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ScreenBoundary } from '@/components/screen-boundary'
import type { PermissionKey } from '@shared/permissions'
import { api, call } from '@/lib/api'
import { Flame, Logo } from '@/components/brand/logo'
import { appStateQuery, startSession, updateQuery, useUser } from '@/lib/session'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Any one of these rights is enough. */
  permission?: PermissionKey | PermissionKey[]
}

/** Only screens that exist. New modules add their line with their phase. */
const NAVIGATION: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { to: '/', label: 'Accueil', icon: Home },
      { to: '/vente', label: 'Vente rapide', icon: ShoppingBag, permission: 'sales.create' },
      { to: '/ventes', label: 'Ventes', icon: ReceiptText, permission: 'sales.view' },
      { to: '/parfums', label: 'Parfums', icon: SprayCan, permission: 'products.view' },
      { to: '/stock', label: 'Stock', icon: Boxes, permission: 'stock.view' },
      { to: '/clients', label: 'Clients', icon: Contact, permission: 'customers.view' },
      { to: '/fidelite', label: 'Fidélité', icon: Gift, permission: 'customers.view' },
      { to: '/caisse', label: 'Caisse', icon: Banknote, permission: ['cash.manage', 'finance.view'] },
      { to: '/finances', label: 'Finances', icon: Wallet, permission: 'finance.view' },
      { to: '/rapports', label: 'Rapports', icon: ChartColumn, permission: 'reports.view' }
    ]
  },
  {
    label: 'Administration',
    items: [
      { to: '/utilisateurs', label: 'Utilisateurs', icon: Users, permission: 'users.manage' },
      { to: '/roles', label: 'Rôles et droits', icon: ShieldCheck, permission: 'users.manage' },
      { to: '/activite', label: "Journal d'activité", icon: ScrollText, permission: 'audit.view' },
      { to: '/sauvegardes', label: 'Sauvegardes', icon: DatabaseBackup, permission: 'backups.manage' },
      { to: '/parametres', label: 'Paramètres', icon: Settings, permission: 'settings.manage' }
    ]
  }
]

/** `compact` shows the icon alone, its name on hover. */
function SideLink({ to, label, icon: Icon, compact = false }: NavItem & { compact?: boolean }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      title={label}
      className={({ isActive }) =>
        cn(
          'relative flex h-8.5 items-center gap-3 rounded-lg px-3 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-gold',
          isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground [&_svg]:text-gold'
        )
      }
    >
      <Icon className="size-4.5 shrink-0" />
      <span className={compact ? 'sr-only' : 'truncate max-lg:sr-only'}>{label}</span>
    </NavLink>
  )
}

export function AppShell() {
  const user = useUser()
  const { pathname } = useLocation()
  const { data: state } = useQuery(appStateQuery)
  const { data: update } = useQuery({ ...updateQuery(), enabled: user.can('updates.manage') })
  const logout = useMutation({
    mutationFn: () => call(api.auth.logout()),
    onSettled: () => startSession(null)
  })

  return (
    <div className="flex h-full">
      <nav
        aria-label="Navigation principale"
        className="flex w-60 shrink-0 flex-col bg-sidebar px-3 pt-5 pb-3 text-sidebar-foreground max-lg:w-17"
      >
        {/* The boutique's own logo when it has one, otherwise the Misk wordmark. */}
        <div className="mb-3 grid justify-items-center" title={state?.boutique?.name}>
          {state?.boutique?.logo ? (
            <img src={state.boutique.logo} alt={state.boutique.name} className="max-h-24 max-w-full rounded-lg bg-card object-contain p-1.5" />
          ) : (
            <>
              <Logo className="text-sidebar-accent-foreground max-lg:hidden" />
              <Flame className="h-9 lg:hidden" />
            </>
          )}
        </div>
        <div className="-mx-3 grid min-h-0 flex-1 content-start gap-2 overflow-x-hidden overflow-y-auto px-3 [scrollbar-color:var(--sidebar-border)_transparent] [scrollbar-width:thin]">
          {NAVIGATION.map((group) => {
            const items = group.items.filter((item) => !item.permission || [item.permission].flat().some(user.can))
            if (items.length === 0) return null
            return (
              <div key={group.label ?? 'main'} className="grid gap-px">
                {group.label && <p className="px-3 pb-1 text-xs opacity-65 max-lg:sr-only">{group.label}</p>}
                {items.map((item) => (
                  <SideLink key={item.to} {...item} label={item.to === '/' && user.can('dashboard.view') ? 'Tableau de bord' : item.label} />
                ))}
              </div>
            )
          })}
        </div>
        <div className="grid gap-1 border-t border-sidebar-border pt-3">
          {update?.status === 'ready' && pathname !== '/a-propos' && (
            <Link
              to="/a-propos"
              title={`Version ${update.available?.version} prête à installer`}
              className="mb-2 flex h-9 items-center gap-3 rounded-lg bg-gold px-3 text-sm font-medium text-sidebar outline-none hover:bg-gold/90 focus-visible:ring-2 focus-visible:ring-sidebar-accent-foreground"
            >
              <ArrowDownToLine className="size-4.5 shrink-0" />
              <span className="truncate max-lg:sr-only">Mise à jour prête</span>
            </Link>
          )}
          <div className="flex items-center gap-1 max-lg:flex-col">
            <div className="min-w-0 flex-1 pl-3 max-lg:sr-only">
              <p className="truncate text-sm font-medium text-sidebar-accent-foreground" title={user.fullName}>{user.fullName}</p>
              <p className="truncate text-xs opacity-75">{user.isOwner ? 'Propriétaire' : user.roleName}</p>
            </div>
            <SideLink to="/compte" label="Mon compte" icon={KeyRound} compact />
            <SideLink to="/a-propos" label="À propos" icon={Info} compact />
          </div>
          <button
            type="button"
            title="Se déconnecter"
            onClick={() => logout.mutate()}
            className="flex h-9 items-center gap-3 rounded-lg px-3 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-gold"
          >
            <LogOut className="size-4.5 shrink-0" />
            <span className="max-lg:sr-only">Se déconnecter</span>
          </button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <ScreenBoundary key={pathname}><Outlet /></ScreenBoundary>
      </main>
    </div>
  )
}

/** Margins and width shared by every screen but the point of sale. */
export const PageFrame = () => (
  <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-8 py-8">
    <Outlet />
  </div>
)
