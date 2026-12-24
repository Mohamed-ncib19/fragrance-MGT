/**
 * Money is an integer number of thousandths of the currency unit (millimes for
 * the dinar), whatever the currency. Floats never carry an amount.
 */
export const CURRENCIES = {
  TND: { symbol: 'DT', decimals: 3, label: 'Dinar tunisien (TND)' },
  EUR: { symbol: '€', decimals: 2, label: 'Euro (EUR)' },
  USD: { symbol: '$', decimals: 2, label: 'Dollar américain (USD)' }
} as const

export type CurrencyCode = keyof typeof CURRENCIES
export const CURRENCY_CODES = Object.keys(CURRENCIES) as [CurrencyCode, ...CurrencyCode[]]

const NBSP = '\u00a0'

/** 1234500 → "1 234,500 DT" */
export const formatMoney = (millimes: number, currency: CurrencyCode = 'TND'): string =>
  `${formatAmount(millimes, currency)}${NBSP}${CURRENCIES[currency].symbol}`

/** Without the symbol: "1 234,500" */
export function formatAmount(millimes: number, currency: CurrencyCode = 'TND'): string {
  if (!Number.isSafeInteger(millimes)) throw new RangeError('Montant invalide')
  const { decimals } = CURRENCIES[currency]
  const abs = Math.abs(millimes)
  const step = 10 ** (3 - decimals)
  const minor = Math.round(abs / step)
  const base = 10 ** decimals
  const whole = String(Math.trunc(minor / base)).replace(/\B(?=(\d{3})+$)/g, NBSP)
  const fraction = String(minor % base).padStart(decimals, '0')
  return `${millimes < 0 && minor > 0 ? '−' : ''}${whole},${fraction}`
}

/**
 * "1 250,5" → 1250500. Works on the text, so 0,1 + 0,2 style errors cannot
 * appear. Returns null for anything that is not a plain non-negative amount.
 */
export function parseMoney(text: string, currency: CurrencyCode = 'TND'): number | null {
  const clean = text.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  const match = /^(\d+)(?:\.(\d*))?$/.exec(clean)
  if (!match) return null
  const fraction = match[2] ?? ''
  if (fraction.length > CURRENCIES[currency].decimals) return null
  const value = Number(match[1]) * 1000 + Number(fraction.padEnd(3, '0'))
  return Number.isSafeInteger(value) ? value : null
}
