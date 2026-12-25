import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { ArrowDownToLine, CircleHelp, LogOut, Plus, Settings, UserRound, type LucideIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api, call } from '@/lib/api'
import { hasGuide, screenGuide, tour, type GuideStep } from '@/lib/guide'
import { allowed, NAVIGATION, SETTINGS } from '@/lib/navigation'
import { appStateQuery, queryClient, sessionQuery, startSession, updateQuery, useUser } from '@/lib/session'
import { Flame, Logo } from '@/components/brand/logo'
import { Guide } from '@/components/guide'
import { ScreenBoundary } from '@/components/screen-boundary'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

const line = 'flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-gold'
const current = 'bg-sidebar-accent font-medium text-sidebar-accent-foreground [&_svg]:text-gold'

/** Below 1024px the menu keeps its icons only, their names on hover. */
function Entry({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <>
      <Icon className="size-4.5 shrink-0" />
      <span className="truncate max-lg:sr-only">{label}</span>
    </>
  )
}

export function AppShell() {
  const user = useUser()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { data: state } = useQuery(appStateQuery)
  const { data: update } = useQuery({ ...updateQuery(), enabled: user.can('updates.manage') })
  const [guide, setGuide] = useState<GuideStep[] | null>(() => (user.guideSeen ? null : tour(user)))
  const logout = useMutation({
    mutationFn: () => call(api.auth.logout()),
    onSettled: () => startSession(null)
  })
  const settings = allowed(SETTINGS, user.can)
  const inSettings = SETTINGS.some(({ to }) => to === pathname)

  const closeGuide = (): void => {
    setGuide(null)
    if (user.guideSeen) return
    // The first visit ends where work begins, wherever it was left.
    void navigate('/')
    // Not written down: the guide simply comes back next time.
    void call(api.auth.guideSeen()).then((me) => queryClient.setQueryData(sessionQuery.queryKey, (now) => now && me), () => undefined)
  }

  return (
    <div className="flex h-full">
      <nav
        aria-label="Navigation principale"
        className="flex w-60 shrink-0 flex-col bg-sidebar px-3 pt-5 pb-3 text-sidebar-foreground max-lg:w-17 max-lg:pt-4"
      >
        {/* The boutique's own logo when it has one, otherwise the Misk wordmark. */}
        <div className="mb-4 grid justify-items-center" title={state?.boutique?.name}>
          {state?.boutique?.logo ? (
            <img src={state.boutique.logo} alt={state.boutique.name} className="max-h-24 max-w-full rounded-lg bg-card object-contain p-1.5" />
          ) : (
            <>
              <Logo className="text-sidebar-accent-foreground max-lg:hidden" />
              <Flame className="h-9 lg:hidden" />
            </>
          )}
        </div>
        <div data-guide="menu" className="flex min-h-0 flex-1 flex-col">
          {user.can('sales.create') && (
            <NavLink
              to="/vente" title="Nouvelle vente"
              className={({ isActive }) => cn(
                'mb-3 flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-gold font-semibold text-sidebar outline-none hover:bg-gold/90 focus-visible:ring-2 focus-visible:ring-sidebar-accent-foreground',
                isActive && 'ring-2 ring-sidebar-accent-foreground'
              )}
            >
              <Plus className="size-5 shrink-0" />
              <span className="max-lg:sr-only">Nouvelle vente</span>
            </NavLink>
          )}
          <div className="-mx-3 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 [scrollbar-color:var(--sidebar-border)_transparent] [scrollbar-width:thin]">
            <div className="grid gap-3 max-lg:gap-1.5">
              {NAVIGATION.map(({ label, items }) => ({ label, items: allowed(items, user.can) })).filter(({ items }) => items.length > 0).map((group) => (
                <div key={group.label} role="group" aria-label={group.label} className="grid gap-px max-lg:border-t max-lg:border-sidebar-border max-lg:pt-1.5 max-lg:first:border-0 max-lg:first:pt-0">
                  <p aria-hidden="true" className="px-3 pb-0.5 text-xs text-sidebar-foreground/65 max-lg:hidden">{group.label}</p>
                  {group.items.map(({ to, label, icon }) => (
                    <NavLink key={to} to={to} end={to === '/'} title={label} className={({ isActive }) => cn(line, 'h-8.5 max-lg:h-8', isActive && current)}>
                      <Entry icon={icon} label={label} />
                    </NavLink>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-2 grid gap-px border-t border-sidebar-border pt-2">
          {update?.status === 'ready' && pathname !== '/a-propos' && (
            <Link
              to="/a-propos"
              title={`Version ${update.available?.version} prête à installer`}
              className={cn(line, 'mb-1 border border-gold/60 font-medium text-gold')}
            >
              <Entry icon={ArrowDownToLine} label="Mise à jour prête" />
            </Link>
          )}
          {settings[0] && (
            <Link to={settings[0].to} data-guide="settings" title="Réglages" aria-current={inSettings ? 'page' : undefined} className={cn(line, inSettings && current)}>
              <Entry icon={Settings} label="Réglages" />
            </Link>
          )}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger data-guide="help" title="Aide" className={cn(line, 'data-[state=open]:bg-sidebar-accent')}>
              <Entry icon={CircleHelp} label="Aide" />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end" sideOffset={10} className="w-60">
              {hasGuide(pathname) && (
                <DropdownMenuItem
                  onSelect={() => {
                    const steps = screenGuide(pathname)
                    if (steps.length > 0) setGuide(steps)
                  }}
                >
                  Expliquer cet écran
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setGuide(tour(user))}>Visite de l'application</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void navigate('/a-propos')}>À propos de l'application</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <NavLink to="/compte" title={`Mon compte, ${user.fullName}`} className={({ isActive }) => cn(line, 'h-12 max-lg:h-9', isActive && current)}>
            <UserRound className="size-4.5 shrink-0" />
            <span className="sr-only">Mon compte,</span>
            <span className="min-w-0 max-lg:sr-only">
              <span className="block truncate font-medium text-sidebar-accent-foreground">{user.fullName}</span>
              <span className="block truncate text-xs font-normal opacity-75">{user.isOwner ? 'Propriétaire' : user.roleName}</span>
            </span>
          </NavLink>
          <button type="button" title="Se déconnecter" onClick={() => logout.mutate()} className={line}>
            <Entry icon={LogOut} label="Se déconnecter" />
          </button>
        </div>
      </nav>
      {/* "relative" keeps the hidden inputs of lists and switches in here: without it
          they are placed from the window, which then scrolls the menu away. */}
      <main className="relative min-w-0 flex-1 overflow-y-auto">
        <ScreenBoundary key={pathname}><Outlet /></ScreenBoundary>
      </main>
      {guide && <Guide steps={guide} onClose={closeGuide} />}
    </div>
  )
}

/** Margins and width shared by every screen but the point of sale. */
export const PageFrame = () => (
  <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-8 py-8">
    <Outlet />
  </div>
)

/** One tab per subject, above the screens that are set once and rarely changed. */
export function SettingsFrame() {
  const tabs = allowed(SETTINGS, useUser().can)
  return (
    <>
      {tabs.length > 1 && (
        <nav aria-label="Réglages" className="-mt-2 flex flex-wrap gap-x-6 border-b">
          {tabs.map(({ to, label }) => (
            <NavLink
              key={to} to={to}
              className={({ isActive }) => cn(
                '-mb-px border-b-2 border-transparent py-2.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                isActive && 'border-gold font-medium text-foreground'
              )}
            >
              {label}
            </NavLink>
          ))}
        </nav>
      )}
      <Outlet />
    </>
  )
}
