import { useQuery } from '@tanstack/react-query'
import { formatDate, formatDateTime } from '@shared/dates'
import { formatMoney } from '@shared/money'
import { formatQuantity } from '@shared/quantity'
import { settingsQuery } from '@/lib/session'

/** Amounts, quantities and dates written as the boutique chose. */
export function useFormat() {
  const { data } = useQuery(settingsQuery)
  const currency = data?.currency ?? 'TND'
  return {
    currency,
    money: (millimes: number) => formatMoney(millimes, currency),
    /** "2026-12-24" as a local date, never shifted by a time zone. */
    day: (date: string) => {
      const [y, m, d] = date.split('-').map(Number) as [number, number, number]
      return formatDate(new Date(y, m - 1, d), data?.dateFormat)
    },
    moment: (at: number) => formatDateTime(new Date(at), data?.dateFormat)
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
