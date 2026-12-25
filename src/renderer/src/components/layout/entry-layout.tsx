import type { ReactNode } from 'react'
import { BottleArt } from '@/components/brand/bottle-art'
import { Logo } from '@/components/brand/logo'

/** Frame of every screen seen before entering the application. */
export function EntryLayout({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="grid h-full grid-cols-[minmax(17rem,24rem)_1fr]">
      <aside className="flex flex-col overflow-y-auto bg-sidebar p-10 text-sidebar-foreground">{side}</aside>
      <main className="relative overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-10 py-12">{children}</div>
      </main>
    </div>
  )
}

/** Login: still life on the left, logo and form centred on the right. */
export function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-full grid-cols-[2fr_3fr]">
      <div className="overflow-hidden"><BottleArt /></div>
      <main className="relative overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-8 px-8 py-10">{children}</div>
      </main>
    </div>
  )
}

export const Wordmark = () => <Logo className="self-start text-sidebar-accent-foreground" />
