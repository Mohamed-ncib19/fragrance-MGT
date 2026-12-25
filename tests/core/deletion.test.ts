import { describe, expect, it } from 'vitest'
import { connect } from '@core/db/connection'
import { DT, employee, ML, ref, shop } from './helpers'

const perfume = (name: string, sizeId: number) => ({
  name, code: '', brand: '', category: '', description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null,
  prices: [{ sizeId, priceMillimes: 60 * DT }]
})

describe('deleting a perfume', () => {
  it('takes it off every list and its stock out, without touching what was sold', async () => {
    const { run, refused, products, sell, variant, itemOf, cart } = await shop(['Musk Velvet', 'Floral Dream'], 500 * ML)
    const sale = await sell([{ variantId: variant(0), quantity: 2 }])
    const [id, itemId] = [products[0]!.id, itemOf(products[0]!.id)]
    const period = { preset: 'today' } as const
    const before = await run('reports.get', period)
    await run('products.remove', { id })

    expect((await run('products.list', undefined)).map((p) => p.name)).toEqual(['Floral Dream'])
    expect((await run('sales.catalog', undefined)).products.map((p) => p.name)).toEqual(['Floral Dream'])
    expect((await run('stock.items', undefined)).map((i) => i.name)).toEqual(['Floral Dream'])
    // 500 - 2 × 30 ml: gone by a movement that says why.
    const { entries } = await run('stock.movements', { itemId })
    expect(entries[0]).toMatchObject({ itemName: 'Musk Velvet', type: 'adjustment', quantityMilli: -440 * ML, reason: 'Parfum supprimé' })
    const [log] = (await run('audit.list', {})).entries
    expect(log).toMatchObject({ action: 'product.removed', entityLabel: 'Musk Velvet' })

    expect((await run('sales.get', { id: sale.id })).items[0]).toMatchObject({ productName: 'Musk Velvet', net: 90 * DT, canRestock: false })
    const after = await run('reports.get', period)
    expect(after.sales).toEqual(before.sales)
    expect(after.products[0]).toMatchObject({ name: 'Musk Velvet', bottles: 2, revenueMillimes: 90 * DT })
    expect(after.stock.map((s) => s.name)).toEqual(['Musk Velvet', 'Floral Dream'])
    expect((await run('reports.get', { preset: 'custom', from: '2026-12-23', to: '2026-12-23' })).stock.map((s) => s.name)).toEqual(['Floral Dream'])

    // A cart prepared before cannot be paid, and nothing can come back in.
    expect((await run('sales.quote', cart([{ variantId: variant(0) }]))).problems).toContain("Musk Velvet en 30\u00a0ml n'est plus en vente.")
    for (const attempt of [
      refused('products.remove', { id }), refused('products.setActive', { id, isActive: true }),
      refused('products.save', { ...perfume('Musk Velvet', 1), id }),
      refused('stock.adjust', { itemId, countedMilli: 5 * ML, expectedMilli: 0, reason: 'x' }),
      refused('stock.prepare', { clientRef: ref(), productId: id, producedMilli: ML, note: '', lines: [{ itemId: itemOf(products[1]!.id), quantityMilli: ML }] })
    ]) expect((await attempt).code).toBe('NOT_FOUND')
  })

  it('counts a returned bottle as a loss', async () => {
    const { run, refused, products, sell, variant } = await shop(['Musk Velvet'], 500 * ML)
    const sale = await sell([{ variantId: variant(0) }])
    await run('products.remove', { id: products[0]!.id })
    const back = (restock: boolean) => ({ clientRef: ref(), saleId: sale.id, reason: 'Allergie', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock }] })
    expect((await refused('sales.refund', back(true))).message).toContain('ne peut plus être remis en stock')
    expect(await run('sales.refund', back(false))).toMatchObject({ status: 'refunded', refundedMillimes: 45 * DT })
  })

  it('frees its name and its code for a new one', async () => {
    const { run, products, size, paths, app } = await shop(['Musk Velvet'], 0)
    await run('products.remove', { id: products[0]!.id })
    const again = await run('products.save', { ...perfume('Musk Velvet', size(30)), code: 'P001', initialStockMilli: 100 * ML })
    expect(again).toMatchObject({ code: 'P001', stockMilli: 100 * ML })
    expect(again.id).not.toBe(products[0]!.id)
    await run('products.remove', { id: again.id })
    expect(await run('products.list', undefined)).toEqual([])

    // Two deleted perfumes share a name; the database refuses any movement on them.
    app.close()
    const { sqlite, close } = connect(paths.database)
    expect(sqlite.prepare("select count(*) as n from products where name = 'Musk Velvet' and deleted_at is not null").get()).toEqual({ n: 2 })
    expect(() => sqlite.exec(
      "insert into stock_movements (item_id, quantity_milli, type, at, business_date, user_id, reason) select id, 5, 'adjustment', 0, '2026-12-24', 1, '' from stock_items limit 1"
    )).toThrow(/deleted article/)
    close()
  })

  it('needs the right to correct stock while some is left', async () => {
    const boutique = await shop(['Musk Velvet'], 100 * ML)
    const { run, refused, products } = boutique
    const id = products[0]!.id
    await employee(boutique, 'nour', ['products.view', 'products.manage'], 2)
    await employee(boutique, 'sami', ['products.view', 'stock.view', 'stock.create', 'stock.adjust'], 3)
    expect(await refused('products.remove', { id }, 2)).toMatchObject({ code: 'FORBIDDEN', message: expect.stringContaining('100\u00a0ml') })
    expect((await refused('products.remove', { id }, 3)).code).toBe('FORBIDDEN')
    expect((await run('products.list', undefined))[0]!.stockMilli).toBe(100 * ML)
    await run('products.remove', { id: (await run('products.save', perfume('Vide', 1))).id }, 2)
  })
})

describe('deleting what is used to prepare and pack', () => {
  it('creates an article with its quantity, then deletes it', async () => {
    const { run, refused } = await shop([])
    const box = { kind: 'packaging', name: 'Coffret', unit: 'piece', thresholdMilli: null, initialStockMilli: 12 * ML } as const
    expect((await refused('stock.saveItem', { ...box, initialStockMilli: 1500 })).message).toContain('unités entières')
    expect(await run('stock.items', undefined)).toEqual([])
    const saved = await run('stock.saveItem', box)
    expect(saved.quantityMilli).toBe(12 * ML)
    expect((await refused('stock.saveItem', { ...box, id: saved.id })).code).toBe('INVALID_STATE')
    await run('stock.removeItem', { id: saved.id })
    expect(await run('stock.items', undefined)).toEqual([])
    expect((await run('stock.movements', {})).entries.map((m) => [m.reason, m.quantityMilli / ML])).toEqual([['Article supprimé', -12], ['Stock de départ', 12]])
    expect((await run('stock.saveItem', box)).quantityMilli).toBe(12 * ML)
  })

  it('protects a perfume and a bottle still counted at each sale', async () => {
    const { run, refused, products, itemOf, size, sell, variant } = await shop(['Musk Velvet'])
    expect((await refused('stock.removeItem', { id: itemOf(products[0]!.id) })).code).toBe('INVALID_STATE')
    const deduct = (deductBottle: boolean) => run('sizes.save', { id: size(30), volumeMilli: 30 * ML, deductBottle, isActive: true })
    await deduct(true)
    const bottle = async () => (await run('stock.items', undefined)).find((i) => i.kind === 'bottle')
    const { id } = (await bottle())!
    await run('stock.adjust', { itemId: id, countedMilli: 5 * ML, expectedMilli: 0, reason: 'Comptage' })
    const sale = await sell([{ variantId: variant(0) }])
    expect((await refused('stock.removeItem', { id })).message).toContain('à chaque vente de 30\u00a0ml')
    await deduct(false)
    await run('stock.removeItem', { id })
    // The perfume comes back; its bottle, no longer counted, does not.
    await run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'x', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] })
    expect((await run('products.list', undefined))[0]!.stockMilli).toBe(1000 * ML)
    await deduct(true)
    expect(await bottle()).toMatchObject({ quantityMilli: 0 })
    expect((await bottle())!.id).not.toBe(id)
  })

  it('deletes a supplier, whose name stays on past purchases', async () => {
    const boutique = await shop(['Musk Velvet'], 0)
    const { run, refused, products, itemOf } = boutique
    const supplier = await run('suppliers.save', { name: 'Essences Démo', phone: '', notes: '' })
    const delivery = () => ({
      clientRef: ref(), type: 'purchase' as const, supplierId: supplier.id, reference: '', date: '2026-12-24',
      lines: [{ itemId: itemOf(products[0]!.id), quantityMilli: ML, costMillimes: null }]
    })
    await run('stock.receive', delivery())
    await employee(boutique, 'karim', ['stock.view'], 2)
    expect((await refused('suppliers.remove', { id: supplier.id }, 2)).code).toBe('FORBIDDEN')
    await run('suppliers.remove', { id: supplier.id })
    expect(await run('suppliers.list', undefined)).toEqual([])
    expect((await run('stock.movements', {})).entries[0]!.source).toBe('Essences Démo')
    expect((await refused('stock.receive', delivery())).code).toBe('NOT_FOUND')
    expect((await run('suppliers.save', { name: 'Essences Démo', phone: '', notes: '' })).id).not.toBe(supplier.id)
  })
})

describe('deleting a bottle size', () => {
  it('removes its prices everywhere and keeps the sales made with it', async () => {
    const { run, products, size, sell, variant } = await shop(['Musk Velvet'])
    const sale = await sell([{ variantId: variant(0) }])
    await run('sizes.remove', { id: size(30) })
    expect((await run('sizes.list', undefined)).map((s) => s.volumeMilli / ML)).toEqual([50, 80])
    expect((await run('products.list', undefined))[0]!.prices.map((p) => p.volumeMilli / ML)).toEqual([50])
    expect((await run('sales.get', { id: sale.id })).items[0]).toMatchObject({ volumeMilli: 30 * ML, canRestock: true })
    // The same volume can be created again, without its old prices.
    await run('sizes.save', { volumeMilli: 30 * ML, deductBottle: false, isActive: true })
    expect((await run('products.list', undefined)).find((p) => p.id === products[0]!.id)!.prices).toHaveLength(1)
  })
})
