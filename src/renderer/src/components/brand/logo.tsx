import { cn } from 'cn'

/** The flame of the Misk visual board. */
export function Flame({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 208" aria-hidden="true" fill="currentColor" className={cn('text-gold', className)}>
      <path d="M85 2C82 32 49 52 50 90c1 22 17 34 27 52 1-20-14-34-14-57 0-26 20-38 22-62 8 36 30 58 25 96-4 34-36 45-35 87 6-28 43-43 46-87C124 75 89 52 85 2Z" />
      <path d="M25 82C5 103-4 134 8 159c9 19 26 28 41 33-13-10-28-24-32-46-4-24 2-46 8-64Z" />
      <path d="M121 78c14 14 25 30 25 52 0 26-22 46-41 66 25-10 51-30 53-62 2-28-20-46-37-56Z" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('grid justify-items-center', className)} role="img" aria-label="Misk Fragrance">
      <Flame className="h-11" />
      <p aria-hidden="true" className="mt-1.5 font-display text-3xl leading-none">Misk</p>
      <p aria-hidden="true" className="mt-1.5 -mr-[0.3em] text-[0.6rem] tracking-[0.3em] opacity-80">FRAGRANCE</p>
    </div>
  )
}

/** On one line, for the top of the menu. */
export function MenuLogo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)} role="img" aria-label="Misk Fragrance">
      <Flame className="h-9" />
      <div aria-hidden="true">
        <p className="font-display text-2xl leading-none">Misk</p>
        <p className="mt-1 text-[0.55rem] leading-none tracking-[0.3em] opacity-80">FRAGRANCE</p>
      </div>
    </div>
  )
}
