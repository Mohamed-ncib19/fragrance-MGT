import { useState } from 'react'
import { cn } from 'cn'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api, call } from '@/lib/api'
import { tour, type GuideStep } from '@/lib/guide'
import { allowed, screenOf, SETTINGS } from '@/lib/navigation'
import { queryClient, sessionQuery, useUser } from '@/lib/session'
import { Guide } from '@/components/guide'
import { ScreenBoundary } from '@/components/screen-boundary'
import { Sidebar } from './sidebar'

export function AppShell() {
  const user = useUser()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [guide, setGuide] = useState<GuideStep[] | null>(() => (user.guideSeen ? null : tour(user)))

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
      <Sidebar onGuide={setGuide} />
      {/* "relative" keeps the hidden inputs of lists and switches in here: without it
          they are placed from the window, which then scrolls the menu away. */}
      <main className="relative min-w-0 flex-1 overflow-y-auto">
        <ScreenBoundary key={screenOf(pathname)}><Outlet /></ScreenBoundary>
      </main>
      {guide && <Guide steps={guide} onClose={closeGuide} />}
    </div>
  )
}

/** Margins and width shared by the screens that do not fill the window. */
export const PageFrame = () => (
  <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-5 px-8 py-7 max-lg:px-5 short:py-6">
    <Outlet />
  </div>
)

/** One tab per subject, above the screens that are set once and rarely changed. */
export function SettingsFrame() {
  const tabs = allowed(SETTINGS, useUser())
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
