import type { ReactNode } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { ArrowDownToLine, ChevronLeft, CircleHelp, LogOut, Plus, Settings, UserRound, type LucideIcon } from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { api, call } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { plural } from '@/lib/format'
import { hasGuide, screenGuide, tour, type GuideStep } from '@/lib/guide'
import { useMenu } from '@/lib/menu'
import { allowed, NAVIGATION, SETTINGS } from '@/lib/navigation'
import { appStateQuery, startSession, updateQuery, useUser } from '@/lib/session'
import { Mark } from '@/components/brand/logo'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

/** Fades while the menu closes over it. Still read aloud. */
const fades = 'transition-opacity duration-200 rail:opacity-0'

/** The icon keeps its place whether the menu is open or closed: only the label goes. */
function Entry({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <>
      <Icon className="size-4.5 shrink-0" />
      <span className={cn('truncate', fades)}>{label}</span>
    </>
  )
}

/** Names an icon once its label is hidden. */
function Tip({ text, always = false, children }: { text: string; always?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10} className={always ? '' : 'not-rail:hidden'}>{text}</TooltipContent>
    </Tooltip>
  )
}

export function Sidebar({ onGuide }: { onGuide: (steps: GuideStep[]) => void }) {
  const user = useUser()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const menu = useMenu()
  const { data: state } = useQuery(appStateQuery)
  const { data: update } = useQuery({ ...updateQuery(), enabled: user.can('updates.manage') })
  const logout = useMutation({
    mutationFn: () => call(api.auth.logout()),
    onSettled: () => startSession(null)
  })
  const { cart } = useCart()
  const bottles = cart.lines.reduce((sum, { quantity }) => sum + quantity, 0)
  const settings = allowed(SETTINGS, user)
  const saleLabel = bottles > 0 ? `Vente en cours, ${plural(bottles, 'flacon')}` : 'Nouvelle vente'
  const boutique = state?.boutique?.name ?? ''

  return (
    <TooltipProvider delayDuration={150}>
      {menu.isFloating && <div aria-hidden="true" className="fixed inset-0 z-20 animate-in bg-primary/40 fade-in-0" onClick={menu.dismiss} />}
      {/* The room it takes from the screen, then the menu itself, which may open over more. */}
      <div className="menu-width relative z-30 shrink-0 max-lg:w-17">
        <div className="menu-width absolute inset-y-0 left-0">
          <nav
            id="menu" aria-label="Navigation principale"
            className="brand-surface flex h-full flex-col overflow-clip px-3 pt-4 pb-3 text-sidebar-foreground short:pt-3 short:pb-2"
            // Choosing a screen uncovers it.
            onClick={(event) => (event.target as Element).closest('a') && menu.dismiss()}
          >
            <div className="mb-3.5 flex h-10 shrink-0 items-center gap-3 px-1 short:mb-2.5 short:h-9" title={boutique}>
              <Mark className="h-9 w-9 shrink-0" />
              <span className={cn('line-clamp-2 min-w-32 text-[0.95rem] leading-tight font-semibold tracking-tight text-sidebar-accent-foreground', fades)}>{boutique}</span>
            </div>
            <div data-guide="menu" className="flex min-h-0 flex-1 flex-col">
              {user.can('sales.create') && (
                <Tip text={saleLabel}>
                  <NavLink to="/vente" aria-description={bottles > 0 ? saleLabel : undefined} className="menu-sale">
                    <Plus className="size-5 shrink-0" />
                    <span className={fades}>Nouvelle vente</span>
                    {/* The cart is kept while looking elsewhere: it says so. */}
                    {bottles > 0 && pathname !== '/vente' && (
                      <span aria-hidden="true" className="absolute top-1/2 right-2.5 grid h-5.5 min-w-5.5 -translate-y-1/2 place-items-center rounded-full bg-sidebar px-1.5 text-xs text-gold rail:top-0.5 rail:right-0.5 rail:h-4.5 rail:min-w-4.5 rail:translate-y-0 rail:px-1 rail:text-[0.65rem]">{bottles}</span>
                    )}
                  </NavLink>
                </Tip>
              )}
              <div className="-mx-3 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 [scrollbar-color:var(--sidebar-border)_transparent] [scrollbar-width:none]">
                <div className="grid grid-cols-1 gap-2.5 short:gap-1.5">
                  {NAVIGATION.map(({ label, items }) => ({ label, items: allowed(items, user) })).filter(({ items }) => items.length > 0).map((group) => (
                    <div key={group.label} role="group" aria-label={group.label} className="grid grid-cols-1 gap-px">
                      <p aria-hidden="true" className="relative overflow-hidden px-3 pb-0.5 text-xs whitespace-nowrap text-sidebar-foreground/65 rail:short:h-2.5">
                        <span className={fades}>{group.label}</span>
                        <span className="absolute inset-x-3 top-1/2 h-px bg-sidebar-border opacity-0 transition-opacity duration-200 rail:opacity-100" />
                      </p>
                      {group.items.map(({ to, label, icon }) => (
                        <Tip key={to} text={label}>
                          <NavLink to={to} end={to === '/'} className="menu-line"><Entry icon={icon} label={label} /></NavLink>
                        </Tip>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-px border-t border-sidebar-border pt-2 short:mt-1.5 short:pt-1.5">
              {update?.status === 'ready' && pathname !== '/a-propos' && (
                <Tip text={`Version ${update.available?.version} prête à installer`}>
                  <Link to="/a-propos" className="menu-line mb-1 border border-gold/60 font-medium text-gold"><Entry icon={ArrowDownToLine} label="Mise à jour prête" /></Link>
                </Tip>
              )}
              {settings[0] && (
                <Tip text="Réglages">
                  <Link to={settings[0].to} data-guide="settings" aria-current={SETTINGS.some(({ to }) => to === pathname) ? 'page' : undefined} className="menu-line">
                    <Entry icon={Settings} label="Réglages" />
                  </Link>
                </Tip>
              )}
              <DropdownMenu modal={false}>
                <Tip text="Aide">
                  <DropdownMenuTrigger data-guide="help" className="menu-line"><Entry icon={CircleHelp} label="Aide" /></DropdownMenuTrigger>
                </Tip>
                <DropdownMenuContent side="right" align="end" sideOffset={10} className="w-60">
                  {hasGuide(pathname) && (
                    <DropdownMenuItem
                      onSelect={() => {
                        const steps = screenGuide(pathname)
                        if (steps.length > 0) onGuide(steps)
                      }}
                    >
                      Expliquer cet écran
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => onGuide(tour(user))}>Visite de l'application</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void navigate('/a-propos')}>À propos de FragDesk</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <div className="flex items-center gap-1 rail:grid rail:gap-px">
                <Tip text={`Mon compte, ${user.fullName}`}>
                  <NavLink to="/compte" className="menu-line h-11 min-w-0 flex-1 short:h-10 rail:h-8.5 rail:short:h-7.5">
                    <UserRound className="size-4.5 shrink-0" />
                    <span className="sr-only">Mon compte,</span>
                    <span className={cn('min-w-0', fades)}>
                      <span className="block truncate leading-tight font-medium text-sidebar-accent-foreground">{user.fullName}</span>
                      <span className="block truncate text-xs leading-tight font-normal opacity-75">{user.isOwner ? 'Propriétaire' : user.roleName}</span>
                    </span>
                  </NavLink>
                </Tip>
                <Tip text="Se déconnecter" always>
                  <button type="button" aria-label="Se déconnecter" onClick={() => logout.mutate()} className="menu-line w-10.5 shrink-0 rail:w-full"><LogOut className="size-4.5 shrink-0" /></button>
                </Tip>
              </div>
            </div>
          </nav>
          {/* A gold thread down the edge, and what pulls the menu shut along it. */}
          <span aria-hidden="true" className="absolute inset-y-0 right-0 w-px bg-linear-to-b from-gold/70 via-gold/25 to-transparent" />
          <Tip text={menu.isOpen ? 'Réduire le menu (Ctrl+B)' : 'Ouvrir le menu (Ctrl+B)'} always>
            <button type="button" aria-controls="menu" aria-expanded={menu.isOpen} aria-label={menu.isOpen ? 'Réduire le menu' : 'Ouvrir le menu'} onClick={menu.toggle} className="menu-knob">
              <ChevronLeft className="size-3.5 transition-transform duration-300 rail:rotate-180" strokeWidth={2.5} />
            </button>
          </Tip>
        </div>
      </div>
    </TooltipProvider>
  )
}
