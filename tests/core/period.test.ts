import { describe, expect, it } from 'vitest'
import { addDays, bucketKeys, bucketUnit, daysIn, resolvePeriod } from '@shared/period'
import { includedVat } from '@shared/pricing'

describe('periods', () => {
  it('compares a running period with the same stretch of the previous one', () => {
    // 25 December 2026 is a Friday.
    expect(resolvePeriod({ preset: 'today' }, '2026-12-25')).toEqual({
      from: '2026-12-25', to: '2026-12-25', previous: { from: '2026-12-24', to: '2026-12-24' }
    })
    expect(resolvePeriod({ preset: 'week' }, '2026-12-25')).toEqual({
      from: '2026-12-21', to: '2026-12-25', previous: { from: '2026-12-14', to: '2026-12-18' }
    })
    expect(resolvePeriod({ preset: 'month' }, '2026-12-25')).toEqual({
      from: '2026-12-01', to: '2026-12-25', previous: { from: '2026-11-01', to: '2026-11-25' }
    })
    expect(resolvePeriod({ preset: 'last_month' }, '2026-12-25')).toEqual({
      from: '2026-11-01', to: '2026-11-30', previous: { from: '2026-10-01', to: '2026-10-31' }
    })
    expect(resolvePeriod({ preset: 'year' }, '2026-12-25')).toEqual({
      from: '2026-01-01', to: '2026-12-25', previous: { from: '2025-01-01', to: '2025-12-25' }
    })
    expect(resolvePeriod({ preset: 'custom', from: '2026-12-10', to: '2026-12-12' }, '2026-12-25')).toEqual({
      from: '2026-12-10', to: '2026-12-12', previous: { from: '2026-12-07', to: '2026-12-09' }
    })
  })

  it('handles short months, leap years, Sundays and January', () => {
    expect(resolvePeriod({ preset: 'month' }, '2027-03-31').previous).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(resolvePeriod({ preset: 'year' }, '2028-02-29').previous).toEqual({ from: '2027-01-01', to: '2027-02-28' })
    expect(resolvePeriod({ preset: 'last_month' }, '2027-01-05')).toEqual({
      from: '2026-12-01', to: '2026-12-31', previous: { from: '2026-11-01', to: '2026-11-30' }
    })
    // A week starts on Monday: Sunday closes it.
    expect(resolvePeriod({ preset: 'week' }, '2026-12-27').from).toBe('2026-12-21')
    expect(resolvePeriod({ preset: 'week' }, '2026-12-28').from).toBe('2026-12-28')
  })

  it('cuts a period into hours, days or months without a gap', () => {
    expect(bucketUnit({ from: '2026-12-25', to: '2026-12-25' })).toBe('hour')
    expect(bucketUnit({ from: '2026-12-01', to: '2026-12-31' })).toBe('day')
    expect(bucketUnit({ from: '2026-01-01', to: '2026-12-31' })).toBe('month')
    // Clocks change in many countries at the end of March and October.
    for (const range of [{ from: '2026-03-20', to: '2026-04-05' }, { from: '2026-10-20', to: '2026-11-05' }]) {
      const keys = bucketKeys(range, 'day')
      expect(keys).toHaveLength(daysIn(range))
      expect(new Set(keys).size).toBe(17)
      expect(keys.at(-1)).toBe(range.to)
    }
    expect(bucketKeys({ from: '2026-11-15', to: '2027-02-02' }, 'month')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('tax contained in a price', () => {
  it('is taken out of the amount, to the smallest coin', () => {
    expect(includedVat(119_000, 19, 'TND')).toBe(19_000)
    // 45 / 1,19 = 37,8151…: 7,185 of tax.
    expect(includedVat(45_000, 19, 'TND')).toBe(7_185)
    expect(includedVat(10_000, 20, 'EUR')).toBe(1_670)
    expect(includedVat(45_000, null, 'TND')).toBe(0)
    expect(includedVat(0, 19, 'TND')).toBe(0)
  })
})
