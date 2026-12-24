import type { ReactNode } from 'react'

/** Frame of every screen seen before entering the application. */
export function EntryLayout({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="grid h-full grid-cols-[minmax(17rem,24rem)_1fr]">
      <aside className="flex flex-col overflow-y-auto bg-sidebar p-10 text-sidebar-foreground">{side}</aside>
      <main className="overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-10 py-12">{children}</div>
      </main>
    </div>
  )
}

export const Wordmark = () => (
  <p className="font-display text-2xl text-sidebar-accent-foreground">Misk Fragrance</p>
)
