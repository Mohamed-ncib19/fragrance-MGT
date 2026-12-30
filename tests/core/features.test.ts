import { describe, expect, it } from 'vitest'
import type { FeatureKey } from '@shared/features'
import { FEATURES } from '@shared/features'
import { DT, employee, ML, OWNER, ref, shop, unwrap, WINDOW, type Shop } from './helpers'

const turn = (test: Shop, feature: FeatureKey, enabled: boolean) => test.run('settings.setFeature', { feature, enabled })
const session = async (test: Shop) => (await test.run('auth.me', undefined))!
const today = { preset: 'today' } as const

describe('turning features off', () => {
  it('starts with everything, and tells the window what is left', async () => {
    const test = await shop([], 0)
    expect((await session(test)).features).toEqual(FEATURES.map((f) => f.key))
    await turn(test, 'reports', false)
    await turn(test, 'reports', false)
    expect((await session(test)).features).not.toContain('reports')
    expect(await test.refused('reports.get', today)).toMatchObject({ code: 'INVALID_STATE', message: expect.stringContaining('Rapports') })
    await turn(test, 'reports', true)
    await test.run('reports.get', today)
    const log = (await test.run('audit.list', { domain: 'settings' })).entries.filter((e) => e.action.startsWith('settings.feature'))
    expect(log.map((e) => [e.action, e.after])).toEqual([
      ['settings.feature_on', { fonction: 'Rapports' }], ['settings.feature_off', { fonction: 'Rapports' }]
    ])
  })

  it('is the choice of whoever manages the settings', async () => {
    const test = await shop([], 0)
    await employee(test, 'sami', ['sales.create', 'customers.view', 'finance.view'], 2)
    expect((await test.refused('settings.setFeature', { feature: 'cash', enabled: false }, 2)).code).toBe('FORBIDDEN')
    // It holds for everyone at once, and gives nobody a right they did not have.
    await turn(test, 'customers', false)
    expect((await test.refused('customers.list', undefined, 2)).code).toBe('INVALID_STATE')
    expect((await test.refused('cash.state', undefined, 2)).code).toBe('FORBIDDEN')
  })

  it('leaves the rights of each role as they were', async () => {
    const test = await shop([], 0)
    const { roleId } = await employee(test, 'sami', ['customers.view', 'cash.manage'], 2)
    await turn(test, 'cash', false)
    expect((await test.run('roles.list', undefined)).find((r) => r.id === roleId)!.permissions.sort()).toEqual(['cash.manage', 'customers.view'])
    await turn(test, 'cash', true)
    await test.run('cash.state', undefined, 2)
  })

  it('loyalty: gives and counts nothing meanwhile, and finds the counts again', async () => {
    const test = await shop()
    const { run, sell, variant, customer } = test
    const [rule, id] = [await test.activateLoyalty(), await customer()]
    await sell([0, 1, 2, 3].map((i) => ({ variantId: variant(i) })), id)
    expect((await run('customers.get', { id })).rewards).toBe(1)

    await turn(test, 'loyalty', false)
    expect(await run('customers.get', { id })).toMatchObject({ rewards: 0, loyalty: [], rewardHistory: [] })
    expect((await test.refused('sales.create', {
      ...test.cart([{ variantId: variant(4), rewardRuleId: rule.id }], id), clientRef: ref(), expectedTotal: 0, receivedMillimes: null
    })).code).not.toBe('INTERNAL')
    expect((await test.refused('loyalty.rules', undefined)).message).toContain('Fidélité')
    await sell([{ variantId: variant(4) }], id)

    await turn(test, 'loyalty', true)
    const [progress] = (await run('customers.get', { id })).loyalty
    expect(progress).toMatchObject({ available: 1 })
    expect((await run('customers.get', { id })).bottles).toBe(5)
    const free = await sell([{ variantId: variant(4), rewardRuleId: rule.id }], id)
    expect(free.totalMillimes).toBe(0)
  })

  it('customers: a sale goes without one, past names stay, and loyalty follows', async () => {
    const test = await shop()
    const id = await test.customer('Sarah Démo')
    const before = await test.sell([{ variantId: test.variant(0) }], id)
    await turn(test, 'customers', false)
    expect((await session(test)).features).not.toContain('loyalty')
    expect((await test.run('sales.quote', test.cart([{ variantId: test.variant(0) }], id))).problems[0]).toContain('désactivés')
    await test.sell([{ variantId: test.variant(0) }])
    expect((await test.run('sales.get', { id: before.id })).customerName).toBe('Sarah Démo')
    expect((await test.run('reports.get', today)).customers).toBeNull()
    expect((await test.run('dashboard.get', today)).customers).toBeNull()
    await turn(test, 'customers', true)
    expect((await session(test)).features).toContain('loyalty')
    expect((await test.run('customers.list', undefined))[0]).toMatchObject({ fullName: 'Sarah Démo', saleCount: 1 })
  })

  it('cash: not while the drawer is open, and counting starts afresh when it comes back', async () => {
    const test = await shop()
    const open = (amount: number) => test.run('cash.open', { clientRef: ref(), openingMillimes: amount, note: '' })
    await open(100 * DT)
    expect((await test.refused('settings.setFeature', { feature: 'cash', enabled: false })).message).toContain('ouverte')
    await test.run('cash.close', { id: (await test.run('cash.state', undefined)).open!.id, countedMillimes: 100 * DT, leftMillimes: 100 * DT, note: '' })
    expect((await test.run('cash.state', undefined)).expectedOpening).toBe(100 * DT)

    test.clock.advance(60_000)
    await turn(test, 'cash', false)
    for (const attempt of [test.refused('cash.state', undefined), test.refused('cash.sessions', {})]) expect((await attempt).message).toContain('Caisse')
    await test.sell([{ variantId: test.variant(0) }])
    test.clock.advance(60_000)
    await turn(test, 'cash', true)
    expect((await test.run('cash.state', undefined)).expectedOpening).toBeNull()
    await open(145 * DT)
    expect((await test.run('cash.sessions', {})).entries[0]!.openingDifference).toBeNull()
  })

  it('supplies: only perfumes are followed, unless a sale takes an empty bottle out', async () => {
    const test = await shop(['Musk Velvet'])
    await test.run('stock.saveItem', { kind: 'ingredient', name: 'Alcool', unit: 'ml', thresholdMilli: 100 * ML, initialStockMilli: null })
    const size = (deductBottle: boolean) => test.run('sizes.save', { id: test.size(30), volumeMilli: 30 * ML, deductBottle, isActive: true })
    await size(true)
    expect((await test.refused('settings.setFeature', { feature: 'supplies', enabled: false })).message).toContain('30\u00a0ml')
    await size(false)
    await turn(test, 'supplies', false)
    expect((await test.run('stock.items', undefined)).map((i) => i.name)).toEqual(['Musk Velvet'])
    expect((await test.run('reports.get', today)).stock.map((s) => s.name)).toEqual(['Musk Velvet'])
    expect((await test.refused('sizes.save', { id: test.size(30), volumeMilli: 30 * ML, deductBottle: true, isActive: true })).message).toContain('Fournitures')
    expect((await test.refused('stock.saveItem', { kind: 'packaging', name: 'Sac', unit: 'piece', thresholdMilli: null, initialStockMilli: null })).message).toContain('Fournitures')
    await turn(test, 'supplies', true)
    expect((await test.run('stock.items', undefined)).map((i) => i.name)).toContain('Alcool')
  })

  it('finances: no figure is given, no cost is taken, and those declared come back', async () => {
    const test = await shop(['Musk Velvet'])
    const [product] = test.products
    const save = (costMillimes: number | null) => ({
      id: product!.id, name: product!.name, code: product!.code, brand: '', category: '', description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null,
      prices: product!.prices.map((p) => ({ sizeId: p.sizeId, priceMillimes: p.priceMillimes, ...(costMillimes !== null && { costMillimes }) }))
    })
    await test.run('products.save', save(12 * DT))
    await test.sell([{ variantId: test.variant(0) }])
    await turn(test, 'finance', false)
    expect((await test.run('products.list', undefined))[0]!.prices.every((p) => p.costMillimes === null)).toBe(true)
    expect(await test.run('reports.get', today)).toMatchObject({ seesProfits: false })
    for (const attempt of [
      test.refused('finance.summary', today), test.refused('expenses.list', today), test.refused('products.save', save(14 * DT))
    ]) expect((await attempt).message).toContain('Finances')
    // Saving a perfume meanwhile keeps its costs.
    await test.run('products.save', save(null))
    await turn(test, 'finance', true)
    expect((await test.run('products.list', undefined))[0]!.prices[0]!.costMillimes).toBe(12 * DT)
    expect((await test.run('finance.summary', today)).current).toMatchObject({ costMillimes: 12 * DT, uncostedBottles: 0 })
  })
})

describe('deleting a customer', () => {
  it('takes them off every list and keeps what they bought', async () => {
    const test = await shop()
    const { run, refused, sell, variant, cart } = test
    await test.activateLoyalty()
    const id = await test.customer('Sarah Démo', '98 123 456')
    const sale = await sell([0, 1, 2, 3].map((i) => ({ variantId: variant(i) })), id)
    const before = await run('reports.get', today)
    await run('customers.remove', { id })

    expect(await run('customers.list', undefined)).toEqual([])
    expect(await run('loyalty.members', undefined)).toEqual([])
    expect((await run('dashboard.get', today)).customers).toMatchObject({ total: 0 })
    expect(await run('sales.get', { id: sale.id })).toMatchObject({ customerId: null, customerName: 'Sarah Démo', totalMillimes: 180 * DT })
    expect((await run('sales.list', { search: 'sarah' })).entries).toMatchObject([{ customerId: null, customerName: 'Sarah Démo' }])
    const after = await run('reports.get', today)
    expect(after.sales).toEqual(before.sales)
    expect(after.customers!.ranking).toMatchObject([{ customerId: null, fullName: 'Sarah Démo', spentMillimes: 180 * DT }])

    expect((await run('audit.list', {})).entries[0]).toMatchObject({
      action: 'customer.removed', entityLabel: 'Sarah Démo', before: { phone: '98 123 456', offerts_perdus: 1 }
    })
    // Prepared before, a cart in their name cannot be paid.
    expect((await run('sales.quote', cart([{ variantId: variant(0) }], id))).problems).toContain("Ce client n'est plus actif.")
    for (const attempt of [
      refused('customers.remove', { id }), refused('customers.get', { id }), refused('customers.setActive', { id, isActive: true }),
      refused('customers.save', { id, fullName: 'Sarah Démo', phone: '', email: '', notes: '' })
    ]) expect((await attempt).code).toBe('NOT_FOUND')
    // A bottle they bring back is still refunded.
    await run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Allergie', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] })
    // Their number is free, and whoever takes it starts from nothing.
    const again = await test.customer('Sarah Démo', '+216 98 123 456')
    expect(await run('customers.get', { id: again })).toMatchObject({ saleCount: 0, rewards: 0 })
  })

  it('has its own right, apart from the one to deactivate', async () => {
    const test = await shop([], 0)
    const id = await test.customer()
    await employee(test, 'nour', ['customers.view', 'customers.manage'], 2)
    await employee(test, 'sami', ['customers.view', 'customers.delete'], 3)
    expect((await test.refused('customers.remove', { id }, 2)).code).toBe('FORBIDDEN')
    expect(await test.run('customers.setActive', { id, isActive: false }, 2)).toMatchObject({ isActive: false })
    await test.run('customers.remove', { id }, 3)
    unwrap(await test.app.dispatch('auth.login', OWNER, WINDOW))
  })
})

describe('the list of past sales', () => {
  it('says what each one held, and how many each day had', async () => {
    const test = await shop()
    const { run, sell, variant } = test
    await sell([{ variantId: variant(0), quantity: 2 }, { variantId: variant(1, 50) }])
    await sell([{ variantId: variant(2) }])
    test.clock.advance(86_400_000)
    const last = await sell([{ variantId: variant(3) }], null, { kind: 'amount', value: 5 * DT })

    const first = await run('sales.list', { limit: 2 })
    expect(first.entries.map((s) => s.perfumes)).toEqual([
      [{ productName: 'Royal Oud', imageId: null, volumeMilli: 30 * ML, quantity: 1, isReward: false }],
      [{ productName: 'Amber Touch', imageId: null, volumeMilli: 30 * ML, quantity: 1, isReward: false }]
    ])
    expect(first.entries[0]).toMatchObject({ id: last.id, discount: 5 * DT })
    // The second day goes on over the next page: its count is already whole.
    expect(first.days).toEqual({ '2026-12-25': 1, '2026-12-24': 2 })
    const next = await run('sales.list', { limit: 2, beforeId: first.nextBeforeId! })
    expect(next.entries.map((s) => s.perfumes.map((p) => [p.productName, p.quantity]))).toEqual([[['Musk Velvet', 2], ['Floral Dream', 1]]])
    expect(next.days).toEqual({ '2026-12-24': 2 })
    // Searching counts what was found, not the day.
    expect((await run('sales.list', { search: last.number })).days).toEqual({ '2026-12-25': 1 })
  })
})
