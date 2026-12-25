import { describe, expect, it } from 'vitest'
import { connect } from '@core/db/connection'
import { DT, employee, ML, ref, shop } from './helpers'

describe('perfumes and bottle sizes', () => {
  it('starts with the 30, 50 and 80 ml sizes, which the administrator can change', async () => {
    const { run, refused } = await shop([])
    expect((await run('sizes.list', undefined)).map((s) => s.volumeMilli / ML)).toEqual([30, 50, 80])
    const added = await run('sizes.save', { volumeMilli: 100 * ML, deductBottle: false, isActive: true })
    expect((await refused('sizes.save', { volumeMilli: 100 * ML, deductBottle: false, isActive: true })).code).toBe('CONFLICT')
    await run('sizes.remove', { id: added.id })
    expect(await run('sizes.list', undefined)).toHaveLength(3)
  })

  it('refuses to remove or resize a size already sold', async () => {
    const { refused, size } = await shop(['Musk Velvet'])
    expect((await refused('sizes.remove', { id: size(30) })).code).toBe('INVALID_STATE')
    expect((await refused('sizes.save', { id: size(30), volumeMilli: 35 * ML, deductBottle: false, isActive: true })).code).toBe('INVALID_STATE')
  })

  it('gives a code, refuses duplicates and tells how many bottles remain', async () => {
    const { run, refused, products, size } = await shop(['Musk Velvet'], 100 * ML)
    expect(products[0]!.code).toBe('P001')
    const base = { name: 'MUSK  velvet', code: '', brand: '', category: '', description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null, prices: [] }
    expect((await refused('products.save', base)).fields).toEqual({ name: 'Déjà utilisé' })
    expect((await refused('products.save', { ...base, name: 'Autre', code: 'p001' })).fields).toEqual({ code: 'Déjà utilisé' })
    const [listed] = await run('products.list', undefined)
    expect(listed!.prices.map((p) => p.available)).toEqual([3, 2])
    const saved = await run('products.save', {
      ...base, id: listed!.id, name: 'Musk Velvet', prices: [{ sizeId: size(80), priceMillimes: 99 * DT }]
    })
    expect(saved.code).toBe('P001')
    expect(saved.prices.map((p) => [p.volumeMilli / ML, p.available])).toEqual([[80, 1]])
  })
})

describe('a new perfume with its starting stock', () => {
  const form = (name: string, sizeId: number) => ({
    name, code: '', brand: '', category: '', description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null,
    prices: [{ sizeId, priceMillimes: 45 * DT }], initialStockMilli: 500 * ML
  })

  it('can be sold at once, and its quantity comes from a recorded movement', async () => {
    const { run, size } = await shop([])
    const saved = await run('products.save', form('Musk Velvet', size(30)))
    expect(saved).toMatchObject({ stockMilli: 500 * ML, status: 'ok' })
    const { entries } = await run('stock.movements', {})
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ itemName: 'Musk Velvet', quantityMilli: 500 * ML, type: 'initial', reason: 'Stock de départ' })
    const log = await run('audit.list', {})
    expect(log.entries.map((e) => e.action)).toEqual(expect.arrayContaining(['stock.received', 'product.created']))
  })

  it('never changes the stock of a perfume that exists', async () => {
    const { run, refused, products, size, itemOf, quantity } = await shop(['Musk Velvet'], 100 * ML)
    expect((await refused('products.save', { ...form('Musk Velvet', size(30)), id: products[0]!.id })).code).toBe('INVALID_STATE')
    expect(await quantity(itemOf(products[0]!.id))).toBe(100 * ML)
    // Refused for its name: neither a perfume nor a movement is left behind.
    const before = (await run('stock.movements', {})).entries.length
    expect((await refused('products.save', form('musk velvet', size(30)))).code).toBe('CONFLICT')
    expect((await run('stock.movements', {})).entries).toHaveLength(before)
  })

  it('needs the right to record stock', async () => {
    const test = await shop([])
    await employee(test, 'nour', ['products.view', 'products.manage'], 2)
    expect((await test.refused('products.save', form('Musk Velvet', test.size(30)), 2)).code).toBe('FORBIDDEN')
    expect((await test.run('products.save', { ...form('Musk Velvet', test.size(30)), initialStockMilli: null }, 2)).stockMilli).toBe(0)
  })
})

describe('stock ledger', () => {
  it('records a blending with what was really used', async () => {
    const { run, refused, products, itemOf, quantity } = await shop(['Musk Velvet'], 0)
    const oil = await run('stock.saveItem', { kind: 'concentrate', name: 'Concentré musc', unit: 'ml', thresholdMilli: null })
    const alcohol = await run('stock.saveItem', { kind: 'alcohol', name: 'Alcool 96°', unit: 'ml', thresholdMilli: 500 * ML })
    await run('stock.receive', {
      clientRef: ref(), type: 'purchase', supplierId: null, reference: 'F-12', date: '2026-12-23',
      lines: [{ itemId: oil.id, quantityMilli: 200 * ML, costMillimes: 90 * DT }, { itemId: alcohol.id, quantityMilli: 1000 * ML, costMillimes: null }]
    })
    const blend = {
      clientRef: ref(), productId: products[0]!.id, producedMilli: 640 * ML, note: '',
      lines: [{ itemId: oil.id, quantityMilli: 130 * ML }, { itemId: alcohol.id, quantityMilli: 520 * ML }]
    }
    await run('stock.prepare', blend)
    await run('stock.prepare', blend) // Double click.
    expect(await quantity(itemOf(products[0]!.id))).toBe(640 * ML)
    expect(await quantity(oil.id)).toBe(70 * ML)
    expect((await run('stock.items', undefined)).find((i) => i.id === alcohol.id)).toMatchObject({ quantityMilli: 480 * ML, status: 'low' })

    // Not enough concentrate: nothing at all is recorded.
    expect((await refused('stock.prepare', { ...blend, clientRef: ref() })).message).toContain('Stock insuffisant pour Concentré musc')
    expect(await quantity(alcohol.id)).toBe(480 * ML)
    expect(await quantity(itemOf(products[0]!.id))).toBe(640 * ML)
  })

  it('records the difference of a count, and refuses a stale one', async () => {
    const { run, refused, products, itemOf, quantity } = await shop(['Musk Velvet'], 500 * ML)
    const itemId = itemOf(products[0]!.id)
    await run('stock.adjust', { itemId, countedMilli: 480 * ML, expectedMilli: 500 * ML, reason: 'Évaporation' })
    expect(await quantity(itemId)).toBe(480 * ML)
    expect((await refused('stock.adjust', { itemId, countedMilli: 400 * ML, expectedMilli: 500 * ML, reason: 'Ancien écran' })).code).toBe('CONFLICT')
    const { entries } = await run('stock.movements', { itemId })
    expect(entries.map((m) => [m.type, m.quantityMilli / ML])).toEqual([['adjustment', -20], ['initial', 500]])
    expect(entries[0]).toMatchObject({ userName: 'Amira Démo', reason: 'Évaporation', businessDate: '2026-12-24' })
  })

  it('counts bottles in whole units and never below zero', async () => {
    const { run, refused } = await shop([])
    const box = await run('stock.saveItem', { kind: 'packaging', name: 'Coffret', unit: 'piece', thresholdMilli: 5 * ML })
    const receive = (quantityMilli: number) => ({
      clientRef: ref(), type: 'purchase' as const, supplierId: null, reference: '', date: '2026-12-24', lines: [{ itemId: box.id, quantityMilli, costMillimes: null }]
    })
    expect((await refused('stock.receive', receive(1500))).code).toBe('VALIDATION')
    await run('stock.receive', receive(10 * ML))
    const out = { clientRef: ref(), itemId: box.id, quantityMilli: 4 * ML, type: 'use' as const, reason: 'Paquets cadeaux' }
    await run('stock.withdraw', out)
    expect((await run('stock.withdraw', out)).quantityMilli).toBe(6 * ML)
    expect((await refused('stock.withdraw', { ...out, clientRef: ref(), quantityMilli: 7 * ML })).message).toBe(
      'Stock insuffisant pour Coffret : il reste 6, il en faut 7.'
    )
  })

  it('refuses a delivery dated in the future', async () => {
    const { refused, products, itemOf } = await shop(['Musk Velvet'], 0)
    const lines = [{ itemId: itemOf(products[0]!.id), quantityMilli: ML, costMillimes: null }]
    expect((await refused('stock.receive', { clientRef: ref(), type: 'purchase', supplierId: null, reference: '', date: '2026-12-25', lines })).fields).toHaveProperty('date')
  })

  it('hides costs from people who may not see finances', async () => {
    const boutique = await shop([])
    const { run } = boutique
    const box = await run('stock.saveItem', { kind: 'packaging', name: 'Coffret', unit: 'piece', thresholdMilli: null })
    await run('stock.receive', {
      clientRef: ref(), type: 'purchase', supplierId: null, reference: '', date: '2026-12-24', lines: [{ itemId: box.id, quantityMilli: ML, costMillimes: 3 * DT }]
    })
    await employee(boutique, 'karim', ['stock.view'], 2)
    expect((await run('stock.movements', {})).entries[0]!.costMillimes).toBe(3 * DT)
    expect((await run('stock.movements', {}, 2)).entries[0]!.costMillimes).toBeNull()
  })

  it('is protected by the database itself', async () => {
    const { products, itemOf, paths, app } = await shop(['Musk Velvet'], 100 * ML)
    app.close()
    const { sqlite, close } = connect(paths.database)
    const insert = sqlite.prepare(
      `insert into stock_movements (item_id, quantity_milli, type, at, business_date, user_id, reason) values (?, ?, ?, 0, '2026-12-24', 1, '')`
    )
    expect(() => sqlite.exec('update stock_movements set quantity_milli = 1')).toThrow(/append-only/)
    expect(() => sqlite.exec('delete from stock_movements')).toThrow(/append-only/)
    expect(() => insert.run(itemOf(products[0]!.id), -100_001, 'loss')).toThrow(/not enough stock/)
    expect(() => insert.run(itemOf(products[0]!.id), 5, 'sale')).toThrow(/CHECK/)
    close()
  })
})
