import { describe, expect, it } from 'vitest'
import { countRewards, stampsForReward, type Stamp } from '@shared/loyalty'
import { allocate, priceSale, refundAmount, withinDiscountLimit, type PricingLine } from '@shared/pricing'
import { formatNumber, formatQuantity, parseQuantity } from '@shared/quantity'

const line = (unitPrice: number, quantity = 1, more: Partial<PricingLine> = {}): PricingLine => ({
  unitPrice, quantity, discount: null, isReward: false, ...more
})
const stamps = (...products: number[]): Stamp[] => products.map((productId, i) => ({ id: i + 1, productId, earnedAt: i }))

describe('quantities', () => {
  it('formats and reads French quantities without rounding', () => {
    expect(formatNumber(1_250_500)).toBe('1\u00a0250,5')
    expect(formatQuantity(-30_000, 'ml')).toBe('−30\u00a0ml')
    expect(formatQuantity(3000, 'piece')).toBe('3')
    expect(parseQuantity('1 250,5')).toBe(1_250_500)
    expect(parseQuantity('0,1')).toBe(100)
    expect(parseQuantity('2,5', 'piece')).toBeNull()
    for (const wrong of ['', '-3', '1,2345', 'abc', '1e3']) expect(parseQuantity(wrong), wrong).toBeNull()
  })
})

describe('prices of a sale', () => {
  it('applies discounts per line, then on the total', () => {
    const result = priceSale(
      [line(45_000, 2, { discount: { kind: 'percent', value: 1000 } }), line(70_000)], { kind: 'amount', value: 11_000 }, 'TND'
    )
    expect(result.subtotal).toBe(160_000)
    expect(result.discount).toBe(20_000)
    expect(result.total).toBe(140_000)
    expect(result.lines.map((l) => l.net).reduce((a, b) => a + b)).toBe(140_000)
  })

  it('never goes below zero', () => {
    expect(priceSale([line(45_000)], { kind: 'amount', value: 90_000 }, 'TND').total).toBe(0)
    expect(priceSale([line(45_000, 1, { discount: { kind: 'amount', value: 90_000 } })], null, 'TND').total).toBe(0)
  })

  it('charges nothing for a free bottle and gives it no share of the discount', () => {
    const result = priceSale([line(45_000), line(70_000, 1, { isReward: true })], { kind: 'percent', value: 1000 }, 'TND')
    expect(result).toMatchObject({ subtotal: 115_000, rewards: 70_000, discount: 4500, total: 40_500 })
    expect(result.lines[1]).toEqual({ gross: 70_000, discount: 70_000, net: 0 })
  })

  it('keeps lines and total equal, whatever the amounts', () => {
    let seed = 7
    const random = (max: number): number => (seed = (seed * 48_271) % 2_147_483_647) % max
    for (let i = 0; i < 3000; i++) {
      const lines = Array.from({ length: 1 + random(6) }, () =>
        line(1 + random(200_000), 1 + random(5), {
          discount: random(3) === 0 ? { kind: 'percent', value: 1 + random(10_000) } : null, isReward: random(6) === 0
        })
      )
      const currency = random(2) ? 'TND' : 'EUR'
      const result = priceSale(lines, random(2) ? { kind: 'amount', value: 1 + random(300_000) } : { kind: 'percent', value: 1 + random(10_000) }, currency)
      expect(result.total).toBe(result.subtotal - result.discount - result.rewards)
      expect(result.total).toBe(result.lines.reduce((sum, l) => sum + l.net, 0))
      for (const l of result.lines) expect(l.net).toBeGreaterThanOrEqual(0)
    }
  })

  it('splits very large amounts exactly', () => {
    const shares = allocate(999_999_999_999, [1_000_000_000_000, 999_999_999_999, 1])
    expect(shares.reduce((a, b) => a + b)).toBe(999_999_999_999)
  })

  it('checks the discount limit on every line', () => {
    const lines = [line(100_000, 1, { discount: { kind: 'percent', value: 2000 } }), line(100_000)]
    const pricing = priceSale(lines, null, 'TND')
    expect(withinDiscountLimit(lines, pricing, 20, 'TND')).toBe(true)
    // 10 % of the whole sale, but 20 % on one bottle.
    expect(withinDiscountLimit(lines, pricing, 10, 'TND')).toBe(false)
    const one = [line(100, 1, { discount: { kind: 'amount', value: 1 } })]
    expect(withinDiscountLimit(one, priceSale(one, null, 'TND'), 0, 'TND')).toBe(false)
  })

  it('refunds bottle by bottle exactly what was paid', () => {
    const paid = { net: 100_000, quantity: 3 }
    const parts = [0, 1, 2].map((returned) => refundAmount(paid, returned, 1))
    expect(parts.reduce((a, b) => a + b)).toBe(100_000)
    expect(refundAmount(paid, 1, 2)).toBe(parts[1]! + parts[2]!)
  })
})

describe('loyalty count', () => {
  const four = { required: 4, distinct: true }

  it('needs four different perfumes', () => {
    expect(countRewards(stamps(1, 2, 3), four)).toEqual({ available: 0, progress: 3, repeats: 0 })
    expect(countRewards(stamps(1, 1, 1, 1, 1), four)).toEqual({ available: 0, progress: 1, repeats: 4 })
    expect(countRewards(stamps(1, 2, 3, 4), four)).toEqual({ available: 1, progress: 0, repeats: 0 })
  })

  it('keeps extra bottles for the next reward', () => {
    expect(countRewards(stamps(1, 1, 2, 3, 4), four)).toEqual({ available: 1, progress: 1, repeats: 0 })
    expect(countRewards(stamps(1, 1, 2, 2, 3, 3, 4, 4), four)).toEqual({ available: 2, progress: 0, repeats: 0 })
  })

  it('uses repeated perfumes first, so no reward is lost', () => {
    expect(countRewards(stamps(5, 6, 7, 8, 1, 1), { required: 3, distinct: true }).available).toBe(2)
  })

  it('counts every bottle when perfumes may repeat', () => {
    expect(countRewards(stamps(1, 1, 1, 1, 1), { required: 4, distinct: false })).toEqual({ available: 1, progress: 1, repeats: 0 })
    expect(stampsForReward(stamps(1, 1, 1, 1, 1), { required: 4, distinct: false })!.map((s) => s.id)).toEqual([1, 2, 3, 4])
  })
})
