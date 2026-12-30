import type { ReactNode } from 'react'
import wordmark from '@/assets/wordmark.png'
import { Logo, Mark } from '@/components/brand/logo'

/** Frame of every screen seen before entering the application. */
export function EntryLayout({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="grid h-full grid-cols-[minmax(17rem,24rem)_1fr]">
      <aside className="brand-surface flex flex-col overflow-y-auto p-10 text-sidebar-foreground">{side}</aside>
      <main className="relative overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-10 py-12">{children}</div>
      </main>
    </div>
  )
}

/** Login: the application on the left, the boutique and its form on the right. */
export function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-full grid-cols-[2fr_3fr]">
      <div role="img" aria-label="FragDesk" className="brand-surface relative grid place-content-center justify-items-center gap-8 overflow-hidden">
        {/* The curve of light behind the logo. */}
        <svg viewBox="0 0 480 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="absolute inset-0 size-full">
          <defs>
            <linearGradient id="curve" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#ffe9cc" stopOpacity="0.09" />
            </linearGradient>
          </defs>
          <path d="M-40 720C120 560 330 560 420 380 470 280 450 160 520 60V760H-40Z" fill="url(#curve)" />
        </svg>
        <Mark className="relative h-52 short:h-44" />
        <img src={wordmark} alt="" className="relative w-60" />
      </div>
      <main className="relative overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-8 px-8 py-10">{children}</div>
      </main>
    </div>
  )
}

export const Wordmark = () => <Logo className="self-start" />
