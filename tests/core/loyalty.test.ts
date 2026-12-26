import { describe, expect, it } from 'vitest'
import { connect } from '@core/db/connection'
import { DT, ML, ref, shop } from './helpers'

describe('four different perfumes, the fifth free', () => {
  it('waits for the administrator to say what may be given away', async () => {
    const { run, refused, sell, customer, variant } = await shop()
    const [{ categoryName: _name, perfumesForSale: _n, ...rule }] = await run('loyalty.rules', undefined) as [Awaited<ReturnType<typeof run<'loyalty.rules'>>>[number]]
    expect(rule).toMatchObject({ requiredCount: 4, distinctPerfumes: true, categoryId: null, rewardLimit: 'undecided', isActive: false })
    expect((await refused('loyalty.saveRule', { ...rule, isActive: true })).fields).toHaveProperty('rewardLimit')
    expect((await refused('loyalty.saveRule', { ...rule, rewardLimit: 'limited' })).fields).toHaveProperty('rewardLimit')
    const customerId = await customer()
    await sell([0, 1, 2, 3].map((i) => ({ variantId: variant(i) })), customerId)
    expect(await run('loyalty.members', undefined)).toEqual([])
  })

  it('says what was bought, and why the count does not move', async () => {
    const { run, sell, customer, variant, activateLoyalty } = await shop()
    const { categoryName: _name, ...rule } = await activateLoyalty()
    const customerId = await customer()
    const listed = async () => (await run('customers.list', undefined)).find((c) => c.id === customerId)!
    expect(await listed()).toMatchObject({ saleCount: 0, bottles: 0, loyalty: [] })

    // Six bottles in three sales, but only two perfumes.
    await sell([{ variantId: variant(0), quantity: 2 }, { variantId: variant(1) }], customerId)
    await sell([{ variantId: variant(0) }, { variantId: variant(1) }], customerId)
    const last = await sell([{ variantId: variant(0) }], customerId)
    expect(await listed()).toMatchObject({
      saleCount: 3, bottles: 6, rewards: 0, loyalty: [{ required: 4, distinct: true, progress: 2, repeats: 4, available: 0 }]
    })
    expect((await run('customers.get', { id: customerId })).bottles).toBe(6)

    // The administrator lets every bottle count: what was bought is counted again at once.
    await run('loyalty.saveRule', { ...rule, distinctPerfumes: false })
    expect(await listed()).toMatchObject({ rewards: 1, loyalty: [{ distinct: false, progress: 2, repeats: 0, available: 1 }] })

    // A bottle offered is not bought, a bottle returned no longer is.
    await sell([{ variantId: variant(2), rewardRuleId: rule.id }], customerId)
    expect(await listed()).toMatchObject({ saleCount: 4, bottles: 6, rewards: 0 })
    await run('sales.refund', {
      saleId: last.id, clientRef: ref(), reason: 'Allergie', lines: [{ saleItemId: last.items[0]!.id, quantity: 1, restock: false }]
    })
    expect(await listed()).toMatchObject({ saleCount: 4, bottles: 5, loyalty: [{ progress: 1 }] })
  })

  it('knows how many perfumes for sale can count', async () => {
    const { run, activateLoyalty, products } = await shop()
    const { categoryName: _name, ...rule } = await activateLoyalty()
    const forSale = async () => (await run('loyalty.rules', undefined))[0]!.perfumesForSale
    const all = products.length
    expect(await forSale()).toBe(all)
    await run('products.setActive', { id: products[0]!.id, isActive: false })
    await run('products.remove', { id: products[1]!.id })
    expect(await forSale()).toBe(all - 2)
    await run('loyalty.saveRule', { ...rule, minVolumeMilli: 5000 * ML })
    expect(await forSale()).toBe(0)
  })

  it('gives the fifth over several visits, once', async () => {
    const { run, refused, sell, cart, customer, variant, activateLoyalty, quantity, itemOf, products } = await shop()
    const rule = await activateLoyalty()
    const customerId = await customer()
    await sell([{ variantId: variant(0) }, { variantId: variant(1) }], customerId)
    await sell([{ variantId: variant(0), quantity: 3 }], customerId)
    const progress = async () => (await run('customers.get', { id: customerId })).loyalty[0]!
    expect(await progress()).toMatchObject({ available: 0, progress: 2 })
    await sell([{ variantId: variant(2) }, { variantId: variant(3) }], customerId)
    expect(await progress()).toMatchObject({ available: 1, progress: 1 })

    const free = await sell([{ variantId: variant(4, 50), rewardRuleId: rule.id }], customerId)
    expect(free).toMatchObject({ totalMillimes: 0, rewards: 70 * DT, discount: 0 })
    expect(await quantity(itemOf(products[4]!.id))).toBe(950 * ML)
    // The free bottle itself does not count.
    expect(await progress()).toMatchObject({ available: 0, progress: 1 })

    const again = cart([{ variantId: variant(4), rewardRuleId: rule.id }], customerId)
    expect((await refused('sales.create', { ...again, clientRef: ref(), expectedTotal: 0, receivedMillimes: null })).message).toContain("Pas encore assez d'achats")
  })

  it('gives it in the same sale when five are bought together', async () => {
    const { run, sell, cart, customer, variant, activateLoyalty } = await shop()
    const rule = await activateLoyalty()
    const customerId = await customer()
    const lines = [0, 1, 2, 3, 4].map((i) => ({ variantId: variant(i) }))
    const quote = await run('sales.quote', cart(lines, customerId))
    expect(quote.lines.map((l) => l.rewardRuleId)).toEqual(Array(5).fill(rule.id))
    // With only four in the basket, none of them can be the free one.
    const four = await run('sales.quote', cart(lines.slice(0, 4), customerId))
    expect(four.lines.map((l) => l.rewardRuleId)).toEqual(Array(4).fill(null))
    expect(four.loyalty[0]).toMatchObject({ available: 1 })

    lines[4] = { variantId: variant(4), rewardRuleId: rule.id } as (typeof lines)[number]
    const sale = await sell(lines, customerId)
    expect(sale.totalMillimes).toBe(180 * DT)
    expect(sale.items.map((i) => i.usedForReward)).toEqual([1, 1, 1, 1, 0])
  })

  it('needs a customer, and respects the limits chosen', async () => {
    const { run, sell, cart, customer, variant, activateLoyalty } = await shop()
    const rule = await activateLoyalty({ rewardLimit: 'limited', rewardMaxVolumeMilli: 30 * ML })
    expect((await run('sales.quote', cart([{ variantId: variant(0), rewardRuleId: rule.id }]))).problems).toContain('Associez un client pour offrir un parfum.')
    const customerId = await customer()
    await sell([0, 1, 2, 3].map((i) => ({ variantId: variant(i) })), customerId)
    expect((await run('sales.quote', cart([{ variantId: variant(4, 50), rewardRuleId: rule.id }], customerId))).problems).toEqual([
      'Le parfum offert ne peut pas dépasser 30\u00a0ml.'
    ])
    await activateLoyalty({ rewardLimit: 'limited', rewardMaxVolumeMilli: null, rewardMaxPriceMillimes: 40 * DT })
    expect((await run('sales.quote', cart([{ variantId: variant(4), rewardRuleId: rule.id }], customerId))).problems[0]).toContain('40,000')
  })

  it('follows the other conditions: eligible perfumes, discounts, expiry', async () => {
    const { run, sell, customer, variant, activateLoyalty, clock } = await shop()
    await activateLoyalty({ countsDiscounted: false, minVolumeMilli: 50 * ML, validityDays: 30 })
    const customerId = await customer()
    await sell([
      { variantId: variant(0, 50) }, { variantId: variant(1, 50), discount: { kind: 'percent', value: 500 } }, { variantId: variant(2, 30) }
    ], customerId)
    const progress = async () => (await run('customers.get', { id: customerId })).loyalty[0]!.progress
    expect(await progress()).toBe(1)
    clock.advance(31 * 86_400_000)
    expect(await progress()).toBe(0)
  })

  it('lets the administrator add other rules', async () => {
    const { run, sell, customer, variant, activateLoyalty } = await shop()
    const { id: _id, categoryName: _name, ...first } = await activateLoyalty()
    await run('loyalty.saveRule', { ...first, name: 'Dix flacons, le suivant offert', requiredCount: 10, distinctPerfumes: false })
    const customerId = await customer()
    await sell([{ variantId: variant(0), quantity: 3 }], customerId)
    expect((await run('customers.get', { id: customerId })).loyalty.map((l) => [l.required, l.progress])).toEqual([[4, 1], [10, 3]])
  })
})

describe('returns and loyalty', () => {
  it('takes back the count of a returned bottle', async () => {
    const { run, sell, customer, variant, activateLoyalty } = await shop()
    await activateLoyalty()
    const customerId = await customer()
    const sale = await sell([{ variantId: variant(0) }, { variantId: variant(1) }], customerId)
    await run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'x', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] })
    expect((await run('customers.get', { id: customerId })).loyalty[0]!.progress).toBe(1)
  })

  it('gives the purchases back when the free bottle is returned', async () => {
    const { run, sell, customer, variant, activateLoyalty } = await shop()
    const rule = await activateLoyalty()
    const customerId = await customer()
    await sell([0, 1, 2, 3].map((i) => ({ variantId: variant(i) })), customerId)
    const free = await sell([{ variantId: variant(4), rewardRuleId: rule.id }], customerId)
    const after = await run('sales.refund', { clientRef: ref(), saleId: free.id, reason: 'x', lines: [{ saleItemId: free.items[0]!.id, quantity: 1, restock: true }] })
    expect(after).toMatchObject({ refundedMillimes: 0, status: 'refunded' })
    const detail = await run('customers.get', { id: customerId })
    expect(detail.loyalty[0]).toMatchObject({ available: 1 })
    expect(detail.rewardHistory.map((e) => e.kind).sort()).toEqual(['reward', 'reward_cancelled'])
  })

  it('cancels a whole sale of five cleanly', async () => {
    const { run, sell, customer, variant, activateLoyalty, quantity, itemOf, products } = await shop()
    const rule = await activateLoyalty()
    const customerId = await customer()
    const sale = await sell([0, 1, 2, 3, 4].map((i) => ({ variantId: variant(i), ...(i === 4 && { rewardRuleId: rule.id }) })), customerId)
    await run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Annulation', lines: sale.items.map((i) => ({ saleItemId: i.id, quantity: 1, restock: true })) })
    expect((await run('customers.get', { id: customerId })).loyalty[0]).toMatchObject({ available: 0, progress: 0 })
    for (const p of products) expect(await quantity(itemOf(p.id))).toBe(1000 * ML)
  })

  it('cannot use a purchase twice, even by editing the database', async () => {
    const { app, paths, sell, customer, variant, activateLoyalty } = await shop()
    const rule = await activateLoyalty()
    const customerId = await customer()
    await sell([0, 1, 2, 3, 4].map((i) => ({ variantId: variant(i), ...(i === 4 && { rewardRuleId: rule.id }) })), customerId)
    app.close()
    const { sqlite, close } = connect(paths.database)
    expect(() => sqlite.exec('update loyalty_stamps set redemption_id = 1')).toThrow(/already used/)
    close()
  })
})
