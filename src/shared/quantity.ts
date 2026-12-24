/** Quantities are integer thousandths of a unit: 2500 is 2,5 ml, 1000 is one bottle. */
export const UNITS = ['ml', 'g', 'piece'] as const
export type Unit = (typeof UNITS)[number]

const NBSP = '\u00a0'

/** 1250500 → "1 250,5". Trailing zeros carry no information here. */
export function formatNumber(milli: number): string {
  if (!Number.isSafeInteger(milli)) throw new RangeError('Quantité invalide')
  const abs = Math.abs(milli)
  const whole = String(Math.trunc(abs / 1000)).replace(/\B(?=(\d{3})+$)/g, NBSP)
  const fraction = String(abs % 1000).padStart(3, '0').replace(/0+$/, '')
  return `${milli < 0 ? '−' : ''}${whole}${fraction && `,${fraction}`}`
}

export const formatQuantity = (milli: number, unit: Unit): string =>
  unit === 'piece' ? formatNumber(milli) : `${formatNumber(milli)}${NBSP}${unit}`

/** "1 250,5" → 1250500. Null when it is not a plain non-negative quantity. */
export function parseQuantity(text: string, unit: Unit = 'ml'): number | null {
  const clean = text.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  const match = /^(\d+)(?:\.(\d{0,3}))?$/.exec(clean)
  if (!match) return null
  const value = Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'))
  if (!Number.isSafeInteger(value) || (unit === 'piece' && value % 1000 !== 0)) return null
  return value
}
