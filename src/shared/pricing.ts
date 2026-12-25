import { CURRENCIES, type CurrencyCode } from './money'

/** Amounts of a sale. Integers only: the total always equals the sum of its lines. */

export type Discount =
  /** Hundredths of a percent: 1250 is 12,5 %. */
  | { kind: 'percent'; value: number }
  | { kind: 'amount'; value: number }

export interface PricingLine {
  unitPrice: number
  quantity: number
  discount: Discount | null
  /** Free bottle: full price shown, nothing to pay. */
  isReward: boolean
}

export interface PricedLine {
  gross: number
  /** Line discount plus this line's share of the discount on the total. */
  discount: number
  net: number
}

export interface Pricing {
  lines: PricedLine[]
  subtotal: number
  discount: number
  /** Value of the free bottles, not counted as a discount. */
  rewards: number
  total: number
}

/** Smallest amount that can be written in this currency, in thousandths. */
export const smallestAmount = (currency: CurrencyCode): number => 10 ** (3 - CURRENCIES[currency].decimals)

function discountOn(amount: number, discount: Discount | null, step: number): number {
  if (!discount) return 0
  if (discount.kind === 'amount') return Math.min(discount.value, amount)
  return Math.min(amount, Math.round((amount * discount.value) / 10_000 / step) * step)
}

/** Splits `amount` in proportion to `weights`, to the last thousandth. */
export function allocate(amount: number, weights: number[], step = 1): number[] {
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (total === 0 || amount === 0) return weights.map(() => 0)
  const units = BigInt(Math.floor(amount / step))
  const shares = weights.map((w) => Number((units * BigInt(w)) / BigInt(total)) * step)
  let left = amount - shares.reduce((sum, s) => sum + s, 0)
  // The remainder goes to the largest lines first, never above what they cost.
  const order = weights.map((_, i) => i).sort((a, b) => weights[b]! - weights[a]! || a - b)
  while (left > 0) {
    let moved = false
    for (const i of order) {
      const add = Math.min(left, step, weights[i]! - shares[i]!)
      if (add <= 0) continue
      shares[i]! += add
      left -= add
      moved = true
      if (left === 0) break
    }
    if (!moved) break
  }
  return shares
}

export function priceSale(lines: PricingLine[], saleDiscount: Discount | null, currency: CurrencyCode): Pricing {
  const step = smallestAmount(currency)
  const own = lines.map((line) => {
    const gross = line.unitPrice * line.quantity
    return { gross, discount: line.isReward ? gross : discountOn(gross, line.discount, step) }
  })
  const payable = own.map(({ gross, discount }) => gross - discount)
  const shares = allocate(discountOn(payable.reduce((sum, p) => sum + p, 0), saleDiscount, step), payable, step)
  const priced = own.map(({ gross, discount }, i) => ({
    gross, discount: discount + shares[i]!, net: gross - discount - shares[i]!
  }))
  const sum = (pick: (line: PricedLine, i: number) => number): number => priced.reduce((s, l, i) => s + pick(l, i), 0)
  return {
    lines: priced,
    subtotal: sum((l) => l.gross),
    discount: sum((l, i) => (lines[i]!.isReward ? 0 : l.discount)),
    rewards: sum((l, i) => (lines[i]!.isReward ? l.gross : 0)),
    total: sum((l) => l.net)
  }
}

/** True when no line is discounted beyond `maxPercent` (rounding tolerated). */
export function withinDiscountLimit(
  lines: PricingLine[], pricing: Pricing, maxPercent: number, currency: CurrencyCode
): boolean {
  const tolerance = maxPercent > 0 ? smallestAmount(currency) * 100 : 0
  return pricing.lines.every(
    ({ gross, discount }, i) => lines[i]!.isReward || discount * 100 <= gross * maxPercent + tolerance
  )
}

/** Tax contained in an amount that already includes it. */
export function includedVat(amount: number, percent: number | null, currency: CurrencyCode): number {
  const step = smallestAmount(currency)
  return percent ? Math.round((amount * percent) / (100 + percent) / step) * step : 0
}

/** Amount to give back when `quantity` more bottles of a line are returned. */
export function refundAmount(line: { net: number; quantity: number }, alreadyReturned: number, quantity: number): number {
  const upTo = (n: number): number => Math.floor((line.net * n) / line.quantity)
  return upTo(alreadyReturned + quantity) - upTo(alreadyReturned)
}
