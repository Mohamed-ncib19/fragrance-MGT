import type { ComponentProps, ReactNode } from 'react'
import { Search, UserRound } from 'lucide-react'
import { cn } from 'cn'
import { Link } from 'react-router-dom'
import type { LoyaltyProgress, SaleStatus, StockStatus } from '@shared/types'
import { imageUrl, plural, useFormat } from '@/lib/format'
import { StatusBadge } from '@/components/feedback'
import { longKey } from '@/components/period'
import { Input } from '@/components/ui/input'

/** Picture of a perfume, or a plain bottle when there is none. */
export function PerfumeImage({ imageId, className }: { imageId: number | null; className?: string }) {
  if (imageId !== null) return <img src={imageUrl(imageId)} alt="" className={cn('size-10 rounded-md object-cover', className)} />
  return (
    <span className={cn('grid size-10 place-items-center rounded-md bg-muted', className)}>
      <svg viewBox="0 0 40 48" aria-hidden="true" className="h-[72%]">
        <rect x="14" y="3" width="12" height="9" rx="2" fill="var(--primary)" />
        <rect x="17" y="12" width="6" height="4" fill="var(--primary)" opacity="0.75" />
        <rect x="7" y="16" width="26" height="29" rx="4" fill="var(--gold)" opacity="0.28" />
        <path d="M9.5 23h21v17a2.5 2.5 0 0 1-2.5 2.5h-16A2.5 2.5 0 0 1 9.5 40Z" fill="var(--gold)" />
        <rect x="14" y="27" width="12" height="10" rx="1" fill="var(--card)" opacity="0.8" />
      </svg>
    </span>
  )
}

/** The initials of someone. Without a name: a passing customer. */
export function Avatar({ name, className }: { name: string | null; className?: string }) {
  const shape = cn('grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold', className)
  if (name === null) return <span aria-hidden="true" className={cn(shape, 'border border-dashed border-input text-muted-foreground')}><UserRound className="size-[45%]" /></span>
  const words = name.trim().split(/\s+/)
  const initials = [words[0], words.length > 1 ? words.at(-1) : undefined].map((word) => word?.[0] ?? '').join('').toUpperCase()
  return <span aria-hidden="true" className={cn(shape, 'bg-gold/20 text-gold-deep')}>{initials}</span>
}

/** What happened on one day, under its name. Stays in sight while its rows scroll by. */
export function DayGroup({ date, note, children }: { date: string; note?: string; children: ReactNode }) {
  const { recentDay } = useFormat()
  const written = longKey(date, 'day')
  const near = recentDay(date)
  const isNear = !/\d/.test(near)
  return (
    <section aria-label={isNear ? near : written}>
      <h2 className="sticky top-0 z-10 flex items-baseline gap-2.5 border-y bg-muted px-5 py-2 text-sm">
        <span className="font-semibold first-letter:uppercase">{isNear ? near : written}</span>
        {isNear && <span className="text-muted-foreground">{written}</span>}
        {note && <span className="ml-auto text-muted-foreground">{note}</span>}
      </h2>
      <ul className="divide-y">{children}</ul>
    </section>
  )
}

/** Keeps the order: each day once, with what belongs to it. */
export function byDay<T extends { businessDate: string }>(entries: T[]): [string, T[]][] {
  const days = new Map<string, T[]>()
  for (const entry of entries) days.set(entry.businessDate, [...(days.get(entry.businessDate) ?? []), entry])
  return [...days]
}

/** Link of a table row that is "relative": the whole row opens it. */
export function RowLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">
      {children}
    </Link>
  )
}

export function SearchInput({ value, onChange, label, className, ...input }: {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
} & Omit<ComponentProps<typeof Input>, 'value' | 'onChange'>) {
  return (
    <div className={cn('relative w-full max-w-xs', className)}>
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" value={value} onChange={(event) => onChange(event.target.value)} className="pl-9" aria-label={label} {...input} />
    </div>
  )
}

export function StockBadge({ status }: { status: StockStatus }) {
  if (status === 'out') return <StatusBadge tone="danger">Épuisé</StatusBadge>
  if (status === 'low') return <StatusBadge tone="warning">Stock faible</StatusBadge>
  return <StatusBadge tone="success">En stock</StatusBadge>
}

export function SaleBadge({ status }: { status: SaleStatus }) {
  if (status === 'refunded') return <StatusBadge tone="danger">Remboursée</StatusBadge>
  if (status === 'partially_refunded') return <StatusBadge tone="warning">Remboursée en partie</StatusBadge>
  return <StatusBadge tone="success">Payée</StatusBadge>
}

/**
 * One dot per purchase needed; the last, hollow one is the free bottle.
 * `explain` says why bottles just bought may not move the count.
 */
export function LoyaltyDots({ progress, explain = false }: { progress: LoyaltyProgress; explain?: boolean }) {
  const { required, available, distinct } = progress
  const filled = available > 0 ? required : progress.progress
  const label = available > 0 ? plural(available, 'parfum offert', 'parfums offerts') : `${distinct ? plural(filled, 'parfum différent', 'parfums différents') : plural(filled, 'flacon')} sur ${required}`
  if (required > 12) return <span className={cn('text-sm', available > 0 && 'font-medium text-gold-deep')}>{label}</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        {Array.from({ length: required }, (_, i) => (
          <span key={i} className={cn('size-2.5 rounded-full', i < filled ? 'bg-gold' : 'bg-input')} />
        ))}
        <span className={cn('ml-0.5 size-3.5 rounded-full border-2', available > 0 ? 'border-gold bg-gold' : 'border-input')} />
      </span>
      <span className={cn('text-sm', available > 0 ? 'font-medium text-gold-deep' : 'text-muted-foreground')}>{label}</span>
      {explain && available === 0 && progress.repeats > 0 && (
        <span className="basis-full text-xs">Un même parfum ne compte qu'une fois : il en faut un autre pour avancer.</span>
      )}
    </span>
  )
}
