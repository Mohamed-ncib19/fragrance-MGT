import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { DT, ML, employee, ref, shop, type Shop } from './helpers'

const SELLER = 2
const DAY = 86_400_000
const month = { preset: 'month' } as const

/** Declares what each size of a perfume costs. */
const declare = (test: Shop, index: number, costs: Record<number, number | null>, costsFrom?: string) => {
  const p = test.products[index]!
  return test.run('products.save', {
    id: p.id, name: p.name, code: p.code, brand: p.brand, category: p.category, description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null,
    prices: p.prices.map((price) => ({ sizeId: price.sizeId, priceMillimes: price.priceMillimes, costMillimes: costs[price.volumeMilli / ML] ?? null })),
    ...(costsFrom && { costsFrom })
  })
}
const expense = (amount: number, changes: object = {}) => ({
  clientRef: ref(), category: 'Loyer', amountMillimes: amount, date: '2026-12-24', description: '', fromDrawer: false, ...changes
})
const openDrawer = (test: Shop, amount: number) => test.run('cash.open', { clientRef: ref(), openingMillimes: amount, note: '' })
const closeDrawer = async (test: Shop, counted: number, left = counted) =>
  test.run('cash.close', { id: (await test.run('cash.state', undefined)).open!.id, countedMillimes: counted, leftMillimes: left, note: '' })

describe('profit', () => {
  it('is revenue, minus the declared cost, minus expenses', async () => {
    const test = await shop(['Musk Velvet', 'Floral Dream'])
    await declare(test, 0, { 30: 12 * DT, 50: 18 * DT })
    await declare(test, 1, { 30: 10 * DT, 50: 15 * DT })
    // 2 × 45 + 70 = 160, then 10 % off a 45 bottle: 40,500.
    await test.sell([{ variantId: test.variant(0), quantity: 2 }, { variantId: test.variant(1, 50) }])
    await test.sell([{ variantId: test.variant(1), discount: { kind: 'percent', value: 1000 } }])
    await test.run('expenses.create', expense(100 * DT))

    const { current, buckets, expensesByCategory } = await test.run('finance.summary', month)
    expect(current).toMatchObject({
      saleCount: 2, bottles: 4, salesMillimes: 200_500, refundsMillimes: 0, revenueMillimes: 200_500, vatMillimes: 0,
      netRevenueMillimes: 200_500, uncostedBottles: 0, discountsMillimes: 4_500,
      // 2 × 12 + 15 + 10
      costMillimes: 49 * DT, grossProfitMillimes: 151_500, expensesMillimes: 100 * DT, netProfitMillimes: 51_500
    })
    expect(buckets).toHaveLength(24)
    expect(buckets.at(-1)).toEqual({
      key: '2026-12-24', saleCount: 2, netRevenueMillimes: 200_500, costMillimes: 49 * DT, expensesMillimes: 100 * DT, netProfitMillimes: 51_500
    })
    expect(expensesByCategory).toEqual([{ category: 'Loyer', amountMillimes: 100 * DT }])
  })

  it('is not given while a cost is missing, and appears for past sales once declared', async () => {
    const test = await shop(['Musk Velvet', 'Floral Dream'])
    await declare(test, 0, { 30: 12 * DT })
    await test.sell([{ variantId: test.variant(0) }, { variantId: test.variant(1), quantity: 3 }])
    const before = await test.run('finance.summary', month)
    expect(before.current).toMatchObject({ uncostedBottles: 3, costMillimes: null, grossProfitMillimes: null, netProfitMillimes: null })
    expect((await test.run('reports.get', month)).products.map((p) => p.profitMillimes)).toEqual([null, 33 * DT])
    expect(await test.run('dashboard.get', month)).toMatchObject({ uncostedPerfumes: 2 })

    test.clock.advance(3 * DAY)
    await declare(test, 1, { 30: 10 * DT, 50: 15 * DT })
    expect((await test.run('finance.summary', month)).current).toMatchObject({ uncostedBottles: 0, costMillimes: 42 * DT })
  })

  it('keeps past profits when a cost changes, unless the change is dated back', async () => {
    const test = await shop(['Musk Velvet'])
    await declare(test, 0, { 30: 12 * DT })
    await test.sell([{ variantId: test.variant(0) }])
    test.clock.advance(DAY)
    await declare(test, 0, { 30: 20 * DT })
    await test.sell([{ variantId: test.variant(0) }])
    const cost = async () => (await test.run('finance.summary', month)).current.costMillimes
    expect(await cost()).toBe(32 * DT)
    // 20 was a typing mistake: corrected from the same day.
    await declare(test, 0, { 30: 13 * DT }, '2026-12-25')
    expect(await cost()).toBe(25 * DT)
    // Corrected from before the first sale.
    await declare(test, 0, { 30: 11 * DT }, '2026-12-01')
    expect(await cost()).toBe(22 * DT)
    expect((await test.run('products.list', undefined))[0]!.prices[0]!.costMillimes).toBe(11 * DT)
    const p = test.products[0]!
    expect(
      await test.refused('products.save', {
        id: p.id, name: p.name, code: p.code, brand: '', category: '', description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null,
        prices: [{ sizeId: p.prices[0]!.sizeId, priceMillimes: 45 * DT, costMillimes: 5 * DT }], costsFrom: '2026-12-31'
      })
    ).toMatchObject({ code: 'VALIDATION', fields: { costsFrom: 'Date future' } })
  })

  it('gives the cost back with a bottle returned to stock, not with a broken one', async () => {
    const test = await shop(['Musk Velvet'])
    await declare(test, 0, { 30: 12 * DT })
    const sale = await test.sell([{ variantId: test.variant(0), quantity: 3 }])
    const back = (restock: boolean) =>
      test.run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Retour', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock }] })
    await back(true)
    expect((await test.run('finance.summary', month)).current).toMatchObject({ revenueMillimes: 90 * DT, refundsMillimes: 45 * DT, costMillimes: 24 * DT, bottles: 2 })
    await back(false)
    expect((await test.run('finance.summary', month)).current).toMatchObject({ revenueMillimes: 45 * DT, refundsMillimes: 90 * DT, costMillimes: 24 * DT, bottles: 1 })
  })

  it('counts a refund on the day it is made, and a free bottle as a cost', async () => {
    const test = await shop()
    for (const i of [0, 1, 2, 3, 4]) await declare(test, i, { 30: 10 * DT })
    const rule = await test.activateLoyalty()
    const customer = await test.customer()
    const sale = await test.sell([
      ...[0, 1, 2, 3].map((i) => ({ variantId: test.variant(i) })), { variantId: test.variant(4), rewardRuleId: rule.id }
    ], customer)
    expect((await test.run('finance.summary', { preset: 'today' })).current).toMatchObject({
      revenueMillimes: 180 * DT, rewardsMillimes: 45 * DT, discountsMillimes: 0, costMillimes: 50 * DT, grossProfitMillimes: 130 * DT
    })
    test.clock.advance(DAY)
    await test.run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Retour', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] })
    const { current, previous } = await test.run('finance.summary', { preset: 'today' })
    expect(current).toMatchObject({ saleCount: 0, revenueMillimes: -45 * DT, costMillimes: -10 * DT })
    expect(previous).toMatchObject({ saleCount: 1, revenueMillimes: 180 * DT })
  })
})

describe('tax', () => {
  it('is contained in the price, kept with the sale, and leaves profits', async () => {
    const test = await shop(['Musk Velvet', 'Floral Dream'])
    for (const i of [0, 1]) await declare(test, i, { 30: 10 * DT, 50: 10 * DT })
    const untaxed = await test.sell([{ variantId: test.variant(0) }])
    expect(untaxed).toMatchObject({ vatPercent: null, vat: 0 })
    await test.setRules({ vatPercent: 19 })
    // 45 × 2 + 70 = 160: 160 − 160 / 1,19 = 25,546.
    const sale = await test.sell([{ variantId: test.variant(0), quantity: 2 }, { variantId: test.variant(1, 50) }])
    expect(sale).toMatchObject({ totalMillimes: 160 * DT, vatPercent: 19, vat: 25_546 })
    expect((await test.run('finance.summary', month)).current).toMatchObject({
      revenueMillimes: 205 * DT, vatMillimes: 25_546, netRevenueMillimes: 179_454, costMillimes: 40 * DT, grossProfitMillimes: 139_454
    })
    // A later change of rate leaves the receipt as it was.
    await test.setRules({ vatPercent: 7 })
    expect(await test.run('sales.get', { id: sale.id })).toMatchObject({ vatPercent: 19, vat: 25_546 })
    // Returned one bottle at a time, the tax given back adds up exactly.
    for (const [item, times] of [[0, 2], [1, 1]] as const) {
      for (let n = 0; n < times; n++) {
        await test.run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Retour', lines: [{ saleItemId: sale.items[item]!.id, quantity: 1, restock: true }] })
      }
    }
    expect((await test.run('finance.summary', month)).current).toMatchObject({ revenueMillimes: 45 * DT, vatMillimes: 0, netRevenueMillimes: 45 * DT })
  })
})

describe('cash drawer', () => {
  it('adds up what it should hold and records the difference', async () => {
    const test = await shop(['Musk Velvet'])
    await openDrawer(test, 100 * DT)
    const sale = await test.sell([{ variantId: test.variant(0), quantity: 2 }])
    await test.run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Retour', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] })
    await test.run('expenses.create', expense(20 * DT, { category: 'Transport', fromDrawer: true }))
    await test.run('expenses.create', expense(500 * DT))
    await test.run('cash.move', { clientRef: ref(), direction: 'in', amountMillimes: 30 * DT, reason: 'Monnaie' })
    await test.run('cash.move', { clientRef: ref(), direction: 'out', amountMillimes: 50 * DT, reason: 'Banque' })
    // 100 + 90 − 45 − 20 + 30 − 50. The rent was not paid from the drawer.
    expect((await test.run('cash.state', undefined)).open).toMatchObject({
      expectedMillimes: 105 * DT, flows: { sales: 90 * DT, refunds: 45 * DT, entries: 30 * DT, withdrawals: 50 * DT, expenses: 20 * DT }
    })
    expect(await closeDrawer(test, 103 * DT, 80 * DT)).toEqual({ differenceMillimes: -2 * DT })
    const { entries: [session] } = await test.run('cash.sessions', {})
    expect(session).toMatchObject({
      openingMillimes: 100 * DT, expectedMillimes: 105 * DT, countedMillimes: 103 * DT, differenceMillimes: -2 * DT, leftMillimes: 80 * DT, openingDifference: null
    })
    expect(await test.run('cash.state', undefined)).toEqual({ open: null, expectedOpening: 80 * DT })
    expect((await test.run('finance.summary', month)).cash).toMatchObject({ sales: 90 * DT, refunds: 45 * DT, differencesMillimes: -2 * DT })
  })

  it('does not stop sales while closed, and counts them at the next opening', async () => {
    const test = await shop(['Musk Velvet'])
    await openDrawer(test, 50 * DT)
    await closeDrawer(test, 50 * DT)
    test.clock.advance(DAY)
    await test.sell([{ variantId: test.variant(0) }])
    expect(await test.run('cash.state', undefined)).toEqual({ open: null, expectedOpening: 95 * DT })
    await openDrawer(test, 90 * DT)
    const { entries } = await test.run('cash.sessions', {})
    expect(entries[0]).toMatchObject({ businessDate: '2026-12-25', openingDifference: -5 * DT, flows: { sales: 0 } })
  })

  it('opens once, closes once, and ignores a double click', async () => {
    const test = await shop(['Musk Velvet'])
    const opening = { clientRef: ref(), openingMillimes: 10 * DT, note: '' }
    await test.run('cash.open', opening)
    await test.run('cash.open', opening)
    expect(await test.refused('cash.open', { ...opening, clientRef: ref() })).toMatchObject({ code: 'CONFLICT' })
    const move = { clientRef: ref(), direction: 'in' as const, amountMillimes: 5 * DT, reason: 'Monnaie' }
    await test.run('cash.move', move)
    await test.run('cash.move', move)
    const { open } = await test.run('cash.state', undefined)
    expect(open!.expectedMillimes).toBe(15 * DT)
    expect(await test.refused('cash.move', { ...move, clientRef: ref(), direction: 'out', amountMillimes: 16 * DT })).toMatchObject({ code: 'CONFLICT' })
    const close = { id: open!.id, countedMillimes: 15 * DT, leftMillimes: 15 * DT, note: '' }
    expect(await test.refused('cash.close', { ...close, leftMillimes: 16 * DT })).toMatchObject({ code: 'VALIDATION' })
    await test.run('cash.close', close)
    expect(await test.refused('cash.close', close)).toMatchObject({ code: 'CONFLICT' })
    expect(await test.refused('cash.move', { ...move, clientRef: ref() })).toMatchObject({ code: 'INVALID_STATE' })
  })

  it('lets a seller count without knowing what is expected', async () => {
    const test = await shop(['Musk Velvet'])
    await employee(test, 'sami', ['sales.create', 'cash.manage', 'audit.view', 'products.view'], SELLER)
    await declare(test, 0, { 30: 12 * DT })
    await test.run('cash.open', { clientRef: ref(), openingMillimes: 100 * DT, note: '' }, SELLER)
    await test.sell([{ variantId: test.variant(0) }], null, null, SELLER)
    const { open } = await test.run('cash.state', undefined, SELLER)
    expect(open).toMatchObject({ openingMillimes: 100 * DT, expectedMillimes: null, flows: null })
    expect(await test.run('cash.close', { id: open!.id, countedMillimes: 140 * DT, leftMillimes: 0, note: '' }, SELLER)).toEqual({ differenceMillimes: null })
    // Nor through another door.
    expect((await test.run('products.list', undefined, SELLER))[0]!.prices[0]!.costMillimes).toBeNull()
    expect((await test.run('sales.catalog', undefined, SELLER)).products[0]!.prices[0]!.costMillimes).toBeNull()
    const log = (await test.run('audit.list', {}, SELLER)).entries.filter((e) => /^(cash|cost)\./.test(e.action))
    expect(log.map((e) => [e.action, e.after])).toEqual([['cash.closed', null], ['cash.opened', null], ['cost.declared', null]])
    for (const channel of ['cash.sessions', 'finance.summary', 'finance.journal', 'expenses.list', 'reports.get', 'dashboard.get'] as const) {
      expect(await test.refused(channel, month as never, SELLER), channel).toMatchObject({ code: 'FORBIDDEN' })
    }
  })

  it('cannot be rewritten, even by editing the database', async () => {
    const test = await shop(['Musk Velvet'])
    await openDrawer(test, 10 * DT)
    await declare(test, 0, { 30: 12 * DT })
    await test.run('expenses.create', expense(DT, { fromDrawer: true }))
    const db = new Database(test.paths.database)
    try {
      const refused = (statement: string, message: RegExp) => expect(() => db.exec(statement), statement).toThrow(message)
      refused('update cash_sessions set opening_millimes = 5', /only be closed/)
      db.exec("update cash_sessions set is_open = 0, closed_at = 1, closed_by = 1, expected_millimes = 9000, counted_millimes = 9000, left_millimes = 0")
      refused('update cash_sessions set counted_millimes = 1', /only be closed/)
      refused("insert into cash_movements (session_id, amount_millimes, reason, at, business_date, user_id) values (1, 1, '', 1, '2026-12-24', 1)", /closed/)
      for (const table of ['expenses', 'cash_movements', 'variant_costs']) {
        refused(`update ${table} set at = 1`, /append-only/)
        refused(`delete from ${table}`, /append-only/)
      }
      refused('delete from cash_sessions', /append-only/)
    } finally {
      db.close()
    }
  })
})

describe('expenses', () => {
  it('are cancelled on their own day, once', async () => {
    const test = await shop(['Musk Velvet'])
    await openDrawer(test, 100 * DT)
    const input = expense(40 * DT, { fromDrawer: true, date: '2026-12-20' })
    await test.run('expenses.create', input)
    await test.run('expenses.create', input)
    const list = await test.run('expenses.list', month)
    expect(list).toMatchObject({ totalMillimes: 40 * DT, categories: ['Loyer'], entries: [{ fromDrawer: true, isCancelled: false }] })
    const { id } = list.entries[0]!
    await test.run('expenses.cancel', { id })
    expect(await test.refused('expenses.cancel', { id })).toMatchObject({ code: 'CONFLICT' })
    expect(await test.run('expenses.list', month)).toMatchObject({ totalMillimes: 0, entries: [{ isCancelled: true }] })
    // The money never left: today's drawer is right again.
    expect((await test.run('cash.state', undefined)).open).toMatchObject({ expectedMillimes: 100 * DT, flows: { expenses: 0 } })
    const { buckets, expensesByCategory } = await test.run('finance.summary', month)
    expect(buckets.every((b) => b.expensesMillimes === 0)).toBe(true)
    expect(expensesByCategory).toEqual([])
  })

  it('leave a drawer already counted as it is', async () => {
    const test = await shop(['Musk Velvet'])
    await openDrawer(test, 100 * DT)
    await test.run('expenses.create', expense(40 * DT, { fromDrawer: true }))
    await closeDrawer(test, 60 * DT)
    await openDrawer(test, 60 * DT)
    await test.run('expenses.cancel', { id: (await test.run('expenses.list', month)).entries[0]!.id })
    expect((await test.run('cash.state', undefined)).open!.expectedMillimes).toBe(60 * DT)
  })

  it('refuse a future date and a closed drawer, recording nothing', async () => {
    const test = await shop(['Musk Velvet'])
    expect(await test.refused('expenses.create', expense(DT, { date: '2026-12-25' }))).toMatchObject({ fields: { date: 'Date future' } })
    expect(await test.refused('expenses.create', expense(DT, { fromDrawer: true }))).toMatchObject({ code: 'INVALID_STATE' })
    expect((await test.run('expenses.list', month)).entries).toEqual([])
  })
})

describe('reports', () => {
  /** Two months of sales, with returns, a discount and a free choice of customers. */
  const activity = async () => {
    const test = await shop()
    for (const i of [0, 1, 2]) await declare(test, i, { 30: 10 * DT, 50: 15 * DT })
    const [amira, bilel, chaima] = [await test.customer('Amira Test'), await test.customer('Bilel Test'), await test.customer('Chaima Test')]
    const at = (y: number, m: number, d: number, h: number) => void (test.clock.now = new Date(y, m - 1, d, h))
    at(2027, 1, 5, 10)
    await test.sell([{ variantId: test.variant(0) }], amira)
    await test.sell([{ variantId: test.variant(1) }], bilel)
    at(2027, 2, 3, 11)
    await test.sell([{ variantId: test.variant(0), quantity: 2 }], amira)
    at(2027, 2, 10, 18)
    const sale = await test.sell([{ variantId: test.variant(1, 50) }, { variantId: test.variant(2), quantity: 3 }], chaima, { kind: 'amount', value: 7 * DT })
    await test.sell([{ variantId: test.variant(0) }])
    at(2027, 2, 12, 9)
    await test.run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Retour', lines: [{ saleItemId: sale.items[1]!.id, quantity: 1, restock: false }] })
    return test
  }

  it('agree with each other and with finances, whatever the angle', async () => {
    const test = await activity()
    const report = await test.run('reports.get', month)
    const { current } = await test.run('finance.summary', month)
    const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0)
    // 90 + (70 + 135 − 7) + 45 = 333, minus a returned bottle.
    expect(current.salesMillimes).toBe(333 * DT)
    const revenue = current.revenueMillimes
    expect(report.sales).toEqual({ revenueMillimes: revenue, saleCount: 3, bottles: 6 })
    expect(sum(report.trend, (p) => p.revenueMillimes)).toBe(revenue)
    expect(sum(report.trend, (p) => p.saleCount)).toBe(3)
    expect(sum(report.products, (p) => p.revenueMillimes)).toBe(revenue)
    expect(sum(report.products, (p) => p.bottles)).toBe(6)
    expect(sum(report.products, (p) => p.profitMillimes!)).toBe(current.grossProfitMillimes)
    expect(sum(report.bySize, (s) => s.revenueMillimes)).toBe(revenue)
    expect(sum(report.trend, (p) => p.previousMillimes ?? 0)).toBe(report.previousSales.revenueMillimes)
    expect(report.previousSales.revenueMillimes).toBe(90 * DT)
    // Perfumes nobody bought are listed too, last.
    expect(report.products.map((p) => p.bottles)).toEqual([3, 2, 1, 0, 0])
  })

  it('tell new customers from those who came back', async () => {
    const { customers } = await (await activity()).run('reports.get', month)
    expect(customers).toMatchObject({ active: 2, added: 1, previousActive: 2, retained: 1, anonymousSales: 1 })
    expect(customers!.ranking.map((c) => [c.fullName, c.bottles])).toEqual([['Chaima Test', 3], ['Amira Test', 2]])
  })

  it('measure what left the stock and how long the rest will last', async () => {
    const { stock } = await (await activity()).run('reports.get', { preset: 'custom', from: '2027-02-01', to: '2027-02-10' })
    // 3 × 30 ml in ten days, 1000 − 120 left.
    expect(stock.find((s) => s.name === 'Musk Velvet')).toMatchObject({ soldMilli: 90 * ML, onHandMilli: 880 * ML, daysLeft: 97 })
    expect(stock.find((s) => s.name === 'Royal Oud')).toMatchObject({ soldMilli: 0, daysLeft: null })
  })

  it('show a day hour by hour', async () => {
    const test = await activity()
    test.clock.now = new Date(2027, 1, 10, 20)
    const { unit, trend } = await test.run('reports.get', { preset: 'today' })
    expect(unit).toBe('hour')
    expect(trend.filter((p) => p.revenueMillimes > 0)).toEqual([{ key: '18', revenueMillimes: 243 * DT, saleCount: 2, previousMillimes: 0 }])
  })

  it('give the dashboard to each according to their rights', async () => {
    const test = await activity()
    expect(await test.run('dashboard.get', month)).toMatchObject({
      sales: { saleCount: 3, previousCount: 2 }, customers: { total: 3, added: 0 }, stock: { watched: 0 }, top: [{ name: 'Musk Velvet', bottles: 3 }, {}, {}]
    })
    await employee(test, 'sami', ['dashboard.view'], SELLER)
    expect(await test.run('dashboard.get', month, SELLER)).toMatchObject({
      sales: { saleCount: 3, revenueMillimes: null, previousMillimes: null }, today: { revenueMillimes: null }, trend: null, customers: null,
      stock: null, recent: null, uncostedPerfumes: null
    })
  })

  it('refuse an impossible period', async () => {
    const test = await shop([])
    expect(await test.refused('reports.get', { preset: 'custom' })).toMatchObject({ code: 'VALIDATION' })
    expect(await test.refused('reports.get', { preset: 'custom', from: '2026-12-10', to: '2026-12-01' })).toMatchObject({ code: 'VALIDATION' })
    expect(await test.refused('reports.get', { preset: 'custom', from: '1900-01-01', to: '2026-12-01' })).toMatchObject({ code: 'VALIDATION' })
  })
})

describe('journal', () => {
  it('lists every operation behind the figures', async () => {
    const test = await shop(['Musk Velvet'])
    await openDrawer(test, 100 * DT)
    const sale = await test.sell([{ variantId: test.variant(0) }])
    test.clock.advance(1000)
    await test.run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Allergie', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] })
    test.clock.advance(1000)
    await test.run('expenses.create', expense(5 * DT, { description: 'Décembre' }))
    test.clock.advance(1000)
    await test.run('stock.receive', {
      clientRef: ref(), type: 'purchase', supplierId: null, reference: 'F-12', date: '2026-12-24',
      lines: [{ itemId: test.itemOf(test.products[0]!.id), quantityMilli: 100 * ML, costMillimes: 200 * DT }]
    })
    test.clock.advance(1000)
    await closeDrawer(test, 99 * DT)
    const { entries } = await test.run('finance.journal', month)
    expect(entries.map((e) => [e.kind, e.label, e.amountMillimes])).toEqual([
      ['difference', 'Comptage de la caisse', -DT], ['purchase', 'Achat de stock, F-12', -200 * DT], ['expense', 'Loyer, Décembre', -5 * DT],
      ['refund', `${sale.number}, Allergie`, -45 * DT], ['sale', sale.number, 45 * DT]
    ])
    const page = await test.run('finance.journal', { ...month, limit: 2, offset: 3 })
    expect(page).toMatchObject({ hasMore: false, entries: [{ kind: 'refund' }, { kind: 'sale', saleId: sale.id }] })
    expect((await test.run('finance.journal', { ...month, kind: 'sale' })).entries).toHaveLength(1)
    // A purchase is not an expense: its cost counts when the perfume is sold.
    expect(await test.run('finance.summary', month)).toMatchObject({ purchases: { totalMillimes: 200 * DT, unpriced: 0 }, current: { expensesMillimes: 5 * DT } })
  })
})

describe('exported report', () => {
  it('holds real numbers in Excel and escapes names in the PDF', async () => {
    const test = await shop(['<b>Musk</b> & "Oud"'])
    await declare(test, 0, { 30: 12 * DT, 50: 1 })
    await test.sell([{ variantId: test.variant(0), quantity: 2 }], await test.customer('=1+1'))
    await test.run('expenses.create', expense(20_500))
    expect(await test.run('reports.export', { ...month, format: 'xlsx' })).toBeNull()

    test.desktop.saveTo = path.join(test.paths.root, 'rapport.xlsx')
    expect(await test.run('reports.export', { ...month, format: 'xlsx' })).toEqual({ name: 'rapport.xlsx' })
    const book = new ExcelJS.Workbook()
    await book.xlsx.readFile(test.desktop.saveTo)
    expect(book.worksheets.map((s) => s.name)).toEqual([
      'Ventes', 'Ventes par jour', 'Résultat', 'Finances par jour', 'Dépenses', 'Caisse', 'Parfums', 'Volumes', 'Clients', 'Stock'
    ])
    const row = (sheet: string, n: number) => (book.getWorksheet(sheet)!.getRow(n).values as unknown[]).slice(1)
    expect(row('Ventes', 6).slice(0, 2)).toEqual(["Chiffre d'affaires", 90])
    expect(row('Dépenses', 6)).toEqual([new Date(Date.UTC(2026, 11, 24)), 'Loyer', '', 20.5])
    expect(row('Résultat', 12)[1]).toBe(45.5)
    expect(row('Parfums', 6)).toEqual(['<b>Musk</b> & "Oud"', 'P001', 2, 90, 66])
    // Text, never a formula.
    expect(row('Clients', 6)[0]).toBe('=1+1')
    expect(book.getWorksheet('Clients')!.getCell('A6').type).toBe(ExcelJS.ValueType.String)

    test.desktop.saveTo = path.join(test.paths.root, 'rapport.pdf')
    await test.run('reports.export', { ...month, format: 'pdf' })
    expect(test.desktop.html).toContain('&lt;b&gt;Musk&lt;/b&gt; &amp; &quot;Oud&quot;')
    expect(test.desktop.html).not.toContain('<b>')
    expect(test.desktop.html).toContain('90,000\u00a0DT')
    await test.run('reports.openLast', undefined)
    expect(test.desktop.opened).toEqual([test.desktop.saveTo])
  })

  it('leaves costs and expenses out for whoever may not see them', async () => {
    const test = await shop(['Musk Velvet'])
    await declare(test, 0, { 30: 12 * DT })
    await test.sell([{ variantId: test.variant(0) }])
    await employee(test, 'sami', ['reports.view'], SELLER)
    test.desktop.saveTo = path.join(test.paths.root, 'rapport.pdf')
    await test.run('reports.export', { ...month, format: 'pdf' }, SELLER)
    expect(test.desktop.html).toContain('Musk Velvet')
    expect(test.desktop.html).not.toMatch(/Bénéfice|Marge|Dépenses|Coût|Caisse/)
    expect(await test.run('reports.get', month, SELLER)).toMatchObject({ seesProfits: false, products: [{ profitMillimes: null }] })
  })

  it('says so when the file cannot be written', async () => {
    const test = await shop([])
    test.desktop.saveTo = path.join(test.paths.root, 'protégé.pdf')
    fs.writeFileSync(test.desktop.saveTo, 'ancien', { mode: 0o444 })
    expect(await test.refused('reports.export', { ...month, format: 'pdf' })).toMatchObject({ code: 'CONFLICT' })
    expect(fs.readFileSync(test.desktop.saveTo, 'utf8')).toBe('ancien')
    fs.chmodSync(test.desktop.saveTo, 0o666)
    expect(await test.refused('reports.openLast', undefined)).toMatchObject({ code: 'NOT_FOUND' })
  })
})
