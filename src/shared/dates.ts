export const DATE_FORMATS = ['dd/MM/yyyy', 'dd MMM yyyy', 'yyyy-MM-dd'] as const
export type DateFormat = (typeof DATE_FORMATS)[number]

const two = (n: number): string => String(n).padStart(2, '0')

/** The shop's calendar day (local time, never UTC) as YYYY-MM-DD. */
export function businessDate(at: Date): string {
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
}

/** [start, end) of a local calendar day in epoch ms; correct across DST. */
export function localDayRange(date: string): [number, number] {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return [new Date(y, m - 1, d).getTime(), new Date(y, m - 1, d + 1).getTime()]
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

export function formatDate(at: Date, format: DateFormat = 'dd/MM/yyyy'): string {
  const y = at.getFullYear()
  if (format === 'yyyy-MM-dd') return businessDate(at)
  if (format === 'dd MMM yyyy') return `${two(at.getDate())} ${MONTHS[at.getMonth()]} ${y}`
  return `${two(at.getDate())}/${two(at.getMonth() + 1)}/${y}`
}

export function formatDateTime(at: Date, format: DateFormat = 'dd/MM/yyyy'): string {
  return `${formatDate(at, format)} ${two(at.getHours())}:${two(at.getMinutes())}`
}
