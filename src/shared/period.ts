import { businessDate } from './dates'

export const PERIOD_PRESETS = ['today', 'week', 'month', 'last_month', 'year', 'custom'] as const
export type PeriodPreset = (typeof PERIOD_PRESETS)[number]

/** Calendar days, both included. */
export interface DateRange {
  from: string
  to: string
}

/** A range and the one it is compared with. */
export interface Period extends DateRange {
  previous: DateRange
}

export type BucketUnit = 'hour' | 'day' | 'month'

const parts = (day: string): [number, number, number] => day.split('-').map(Number) as [number, number, number]
/** Months and days may overflow: Date puts them back in the calendar. */
const dayOf = (y: number, m: number, d: number): string => businessDate(new Date(y, m - 1, d))

export const addDays = (day: string, count: number): string => {
  const [y, m, d] = parts(day)
  return dayOf(y, m, d + count)
}

/** Both ends included: one day counts 1. Noon avoids clock changes. */
export const daysIn = ({ from, to }: DateRange): number => {
  const noon = (day: string): number => {
    const [y, m, d] = parts(day)
    return new Date(y, m - 1, d, 12).getTime()
  }
  return Math.round((noon(to) - noon(from)) / 86_400_000) + 1
}

/** Same day in another month, or that month's last day when it is shorter. */
const sameDay = (y: number, m: number, d: number): string => dayOf(y, m, Math.min(d, new Date(y, m, 0).getDate()))

/**
 * A period still running is compared with the same stretch of the previous one:
 * 1 to 25 December with 1 to 25 November, never with the whole month.
 */
export function resolvePeriod(query: { preset: PeriodPreset } & Partial<DateRange>, today: string): Period {
  const [y, m, d] = parts(today)
  switch (query.preset) {
    case 'today':
      return { from: today, to: today, previous: { from: addDays(today, -1), to: addDays(today, -1) } }
    case 'week': {
      const from = addDays(today, -((new Date(y, m - 1, d).getDay() + 6) % 7))
      return { from, to: today, previous: { from: addDays(from, -7), to: addDays(today, -7) } }
    }
    case 'month':
      return { from: dayOf(y, m, 1), to: today, previous: { from: dayOf(y, m - 1, 1), to: sameDay(y, m - 1, d) } }
    case 'last_month':
      return { from: dayOf(y, m - 1, 1), to: dayOf(y, m, 0), previous: { from: dayOf(y, m - 2, 1), to: dayOf(y, m - 1, 0) } }
    case 'year':
      return { from: dayOf(y, 1, 1), to: today, previous: { from: dayOf(y - 1, 1, 1), to: sameDay(y - 1, m, d) } }
    case 'custom': {
      const range = { from: query.from ?? today, to: query.to ?? today }
      const length = daysIn(range)
      return { ...range, previous: { from: addDays(range.from, -length), to: addDays(range.from, -1) } }
    }
  }
}

/** One bar per hour, day or month: enough to read, never hundreds. */
export const bucketUnit = (range: DateRange): BucketUnit => {
  const days = daysIn(range)
  return days === 1 ? 'hour' : days <= 62 ? 'day' : 'month'
}

/** Every day or month of the range, including those without any sale. */
export function bucketKeys(range: DateRange, unit: 'day' | 'month'): string[] {
  const keys: string[] = []
  if (unit === 'day') for (let day = range.from; day <= range.to; day = addDays(day, 1)) keys.push(day)
  else {
    const [y, m] = parts(range.from)
    for (let i = 0; ; i++) {
      const key = dayOf(y, m + i, 1).slice(0, 7)
      if (key > range.to.slice(0, 7)) break
      keys.push(key)
    }
  }
  return keys
}
