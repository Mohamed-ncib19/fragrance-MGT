import type { ReactNode } from 'react'
import { cn } from 'cn'
import { ArrowDown, ArrowUp, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Change against the previous period, coloured by whether it is good news. */
export function Delta({ now, before, upIsGood = true, onDark = false }: { now: number | null; before: number | null; upIsGood?: boolean; onDark?: boolean }) {
  if (now === null || !before) return null
  const percent = Math.round(((now - before) / Math.abs(before)) * 100)
  const Icon = percent > 0 ? ArrowUp : ArrowDown
  const [neutral, good, bad] = onDark
    ? ['text-sidebar-foreground', 'text-success-light', 'text-destructive-light']
    : ['text-muted-foreground', 'text-success', 'text-destructive']
  return (
    <span
      title="Par rapport à la période précédente"
      className={cn('inline-flex items-center gap-0.5 text-sm font-medium', percent === 0 ? neutral : percent > 0 === upIsGood ? good : bad)}
    >
      {percent === 0 ? 'Stable' : <><Icon className="size-3.5" aria-hidden="true" />{percent > 0 ? '+' : '−'}{Math.abs(percent)}{'\u00a0'}%</>}
    </span>
  )
}

export function Stat({ icon: Icon, label, value, delta, note }: { icon: LucideIcon; label: string; value: string; delta?: ReactNode; note?: ReactNode }) {
  return (
    <section aria-label={label} className="flex min-w-0 items-start gap-4 rounded-xl border bg-card p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-gold-deep"><Icon className="size-5" /></span>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="truncate text-xl leading-tight font-semibold tracking-tight [font-variant-numeric:proportional-nums]" title={value}>{value}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">{delta}{note}</div>
      </div>
    </section>
  )
}

/** Views of one screen, as pills. */
export function Views<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((option) => (
        <Button key={option.value} size="sm" variant={option.value === value ? 'default' : 'outline'} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </Button>
      ))}
    </div>
  )
}

/** Ranked amounts, each with a bar in proportion to the largest. */
export function RankedBars({ rows }: { rows: { key: string | number; label: ReactNode; value: number; text: string }[] }) {
  const largest = Math.max(1, ...rows.map((row) => row.value))
  return (
    <ul className="grid gap-3.5">
      {rows.map((row) => (
        <li key={row.key} className="grid gap-1.5">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">{row.label}</span>
            <span className="shrink-0 text-muted-foreground">{row.text}</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-gold" style={{ width: `${Math.max(2, (Math.max(0, row.value) / largest) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
