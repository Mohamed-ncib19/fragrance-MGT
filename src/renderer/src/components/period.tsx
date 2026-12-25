import { useState, type ReactNode } from 'react'
import { businessDate } from '@shared/dates'
import type { BucketUnit, PeriodPreset } from '@shared/period'
import type { PeriodQuery } from '@shared/schemas'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const LABELS: Record<PeriodPreset, string> = {
  today: "Aujourd'hui", week: 'Cette semaine', month: 'Ce mois-ci', last_month: 'Mois dernier', year: 'Cette année', custom: 'Dates au choix'
}

/** The filter shared by every figure below it. */
export function usePeriod(): { query: PeriodQuery; label: string; picker: ReactNode } {
  const today = businessDate(new Date())
  const [preset, setPreset] = useState<PeriodPreset>('month')
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
  const [to, setTo] = useState(today)
  // While a date is being typed, the figures stay on the last valid period.
  const isValid = !!from && !!to && from <= to
  const [range, setRange] = useState({ from, to })
  const change = (next: { from: string; to: string }): void => {
    setFrom(next.from)
    setTo(next.to)
    if (next.from && next.to && next.from <= next.to && next.from >= '2000-01-01') setRange(next)
  }
  return {
    label: LABELS[preset],
    query: preset === 'custom' ? { preset, ...range } : { preset },
    picker: (
      <>
        {preset === 'custom' && (
          <>
            <Input type="date" aria-label="Du" aria-invalid={!isValid} className="w-38 bg-card" value={from} max={to || today} onChange={(e) => change({ from: e.target.value, to })} />
            <Input type="date" aria-label="Au" aria-invalid={!isValid} className="w-38 bg-card" value={to} min={from || undefined} max={today} onChange={(e) => change({ from, to: e.target.value })} />
          </>
        )}
        <Select value={preset} onValueChange={(value) => setPreset(value as PeriodPreset)}>
          <SelectTrigger aria-label="Période" className="w-42 bg-card"><SelectValue /></SelectTrigger>
          <SelectContent position="popper">
            {Object.entries(LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </>
    )
  }
}

const localDate = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number?]
  return new Date(y, m - 1, d ?? 1)
}
const written = (date: Date, options: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat('fr-FR', options).format(date)

/** Under the chart: as short as possible. */
export const shortKey = (key: string, unit: BucketUnit): string =>
  unit === 'hour' ? `${Number(key)} h` : unit === 'day' ? String(Number(key.slice(8))) : written(localDate(key), { month: 'short' })

export const longKey = (key: string, unit: BucketUnit): string =>
  unit === 'hour'
    ? `De ${Number(key)} h à ${Number(key) + 1} h`
    : written(localDate(key), unit === 'day' ? { weekday: 'long', day: 'numeric', month: 'long' } : { month: 'long', year: 'numeric' })
