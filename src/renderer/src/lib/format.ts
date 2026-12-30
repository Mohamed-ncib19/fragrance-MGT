import { useQuery } from '@tanstack/react-query'
import { businessDate, formatDate, formatDateTime } from '@shared/dates'
import { formatMoney } from '@shared/money'
import { addDays } from '@shared/period'
import { formatQuantity } from '@shared/quantity'
import { settingsQuery } from '@/lib/session'

/** The two days people name instead of giving their date. */
const nearDay = (date: string): string | null => {
  const today = businessDate(new Date())
  return date === today ? "Aujourd'hui" : date === addDays(today, -1) ? 'Hier' : null
}

/** Amounts, quantities and dates written as the boutique chose. */
export function useFormat() {
  const { data } = useQuery(settingsQuery)
  const currency = data?.currency ?? 'TND'
  /** "2026-12-24" as a local date, never shifted by a time zone. */
  const day = (date: string): string => {
    const [y, m, d] = date.split('-').map(Number) as [number, number, number]
    return formatDate(new Date(y, m - 1, d), data?.dateFormat)
  }
  return {
    currency,
    money: (millimes: number) => formatMoney(millimes, currency),
    day,
    moment: (at: number) => formatDateTime(new Date(at), data?.dateFormat),
    /** For lists: "Aujourd'hui", "Hier", then the date. */
    recentDay: (date: string) => nearDay(date) ?? day(date),
    time: (at: number) => formatDateTime(new Date(at)).slice(-5),
    /** The same with the time: "Hier, 18:05". */
    recent: (at: number) => {
      const date = new Date(at)
      const near = nearDay(businessDate(date))
      return near ? `${near}, ${formatDateTime(date).slice(-5)}` : formatDateTime(date, data?.dateFormat)
    }
  }
}

export const volume = (milli: number): string => formatQuantity(milli, 'ml')
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n > 1 ? many : one}`
/** "1,4 Mo", as Windows shows it. */
export const fileSize = (bytes: number): string => {
  const [value, unit] = bytes < 1024 ** 2 ? [bytes / 1024, 'Ko'] : bytes < 1024 ** 3 ? [bytes / 1024 ** 2, 'Mo'] : [bytes / 1024 ** 3, 'Go']
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: value < 10 ? 1 : 0 })}\u00a0${unit}`
}
/** Pictures come from the application itself, by number. */
export const imageUrl = (id: number): string => `misk://app/media/${id}`
