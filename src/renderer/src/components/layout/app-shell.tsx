import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { Home, Info, KeyRound, LogOut, ScrollText, Settings, ShieldCheck, Users, type LucideIcon } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import type { PermissionKey } from '@shared/permissions'
import { api, call } from '@/lib/api'
import { appStateQuery, startSession, useUser } from '@/lib/session'
import { useQuery } from '@tanstack/react-query'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  permission?: PermissionKey
}

/** Only screens that exist. New modules add their line with their phase. */
const NAVIGATION: { label: string | null; items: NavItem[] }[] = [
  { label: null, items: [{ to: '/', label: 'Accueil', icon: Home }] },
  {
    label: 'Administration',
    items: [
      { to: '/utilisateurs', label: 'Utilisateurs', icon: Users, permission: 'users.manage' },
      { to: '/roles', label: 'Rôles et droits', icon: ShieldCheck, permission: 'users.manage' },
      { to: '/activite', label: "Journal d'activité", icon: ScrollText, permission: 'audit.view' },
      { to: '/parametres', label: 'Paramètres', icon: Settings, permission: 'settings.manage' }
    ]
  }
]

function SideLink({ to, label, icon: Icon }: NavItem) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        cn(
          'relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-gold',
          isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground [&_svg]:text-gold'
        )
      }
    >
      <Icon className="size-4.5 shrink-0" />
      <span className="truncate max-lg:sr-only">{label}</span>
    </NavLink>
  )
}

export function AppShell() {
  const user = useUser()
  const { data: state } = useQuery(appStateQuery)
  const logout = useMutation({
    mutationFn: () => call(api.auth.logout()),
    onSettled: () => startSession(null)
  })

  return (
    <div className="flex h-full">
      <nav
        aria-label="Navigation principale"
        className="flex w-60 shrink-0 flex-col overflow-y-auto bg-sidebar px-3 py-5 text-sidebar-foreground max-lg:w-17"
      >
        <div className="mb-7 flex min-h-10 items-center gap-3 px-1.5">
          {state?.boutique?.logo && (
            <img src={state.boutique.logo} alt="" className="size-8 shrink-0 rounded-md bg-card object-contain" />
          )}
          <p className="font-display text-lg leading-tight text-sidebar-accent-foreground max-lg:sr-only">
            {state?.boutique?.name}
          </p>
        </div>
        <div className="grid gap-6">
          {NAVIGATION.map((group) => {
            const items = group.items.filter((item) => !item.permission || user.can(item.permission))
            if (items.length === 0) return null
            return (
              <div key={group.label ?? 'main'} className="grid gap-1">
                {group.label && <p className="px-3 pb-1 text-xs opacity-65 max-lg:sr-only">{group.label}</p>}
                {items.map((item) => <SideLink key={item.to} {...item} />)}
              </div>
            )
          })}
        </div>
        <div className="mt-auto grid gap-1 border-t border-sidebar-border pt-4">
          <div className="px-3 pb-2 max-lg:sr-only">
            <p className="truncate text-sm font-medium text-sidebar-accent-foreground">{user.fullName}</p>
            <p className="truncate text-xs opacity-75">{user.isOwner ? 'Propriétaire' : user.roleName}</p>
          </div>
          <SideLink to="/compte" label="Mon compte" icon={KeyRound} />
          <SideLink to="/a-propos" label="À propos" icon={Info} />
          <button
            type="button"
            onClick={() => logout.mutate()}
            className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-gold"
          >
            <LogOut className="size-4.5 shrink-0" />
            <span className="max-lg:sr-only">Se déconnecter</span>
          </button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-8 py-8">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
