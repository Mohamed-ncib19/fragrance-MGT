import { describe, expect, it } from 'vitest'
import { connect } from '@core/db/connection'
import { DT, employee, ML, ref, shop, WINDOW } from './helpers'

const count = (file: string, table: string): number => {
  const { sqlite, close } = connect(file)
  const { n } = sqlite.prepare(`select count(*) as n from ${table}`).get() as { n: number }
  close()
  return n
}

describe('selling', () => {
  it('takes the volume sold out of the perfume, whatever the bottle', async () => {
    const { sell, variant, quantity, itemOf, products, run } = await shop()
    const sale = await sell([{ variantId: variant(0, 30), quantity: 2 }, { variantId: variant(0, 50) }])
    expect(sale).toMatchObject({ number: '2026-000001', totalMillimes: 160 * DT, bottles: 3, status: 'completed', userName: 'Amira Démo' })
    expect(await quantity(itemOf(products[0]!.id))).toBe((1000 - 110) * ML)
    const { entries } = await run('stock.movements', { type: 'sale' })
    expect(entries.map((m) => m.quantityMilli / ML)).toEqual([-50, -60])
    expect(entries[0]!.source).toBe('2026-000001')
  })

  it('also takes an empty bottle when the administrator asked for it', async () => {
    const { run, refused, sell, cart, variant, size, quantity } = await shop()
    await run('sizes.save', { id: size(30), volumeMilli: 30 * ML, deductBottle: true, isActive: true })
    const bottle = (await run('stock.items', undefined)).find((i) => i.kind === 'bottle')!
    expect(bottle.name).toBe('Flacon 30\u00a0ml')
    const one = cart([{ variantId: variant(0) }])
    expect((await refused('sales.create', { ...one, clientRef: ref(), expectedTotal: 45 * DT, receivedMillimes: null })).message).toContain('Flacon 30')
    await run('stock.receive', {
      clientRef: ref(), type: 'purchase', supplierId: null, reference: '', date: '2026-12-24', lines: [{ itemId: bottle.id, quantityMilli: 10 * ML, costMillimes: null }]
    })
    const sale = await sell([{ variantId: variant(0), quantity: 2 }])
    expect(await quantity(bottle.id)).toBe(8 * ML)
    // The rule may change; a return still gives back what this sale took.
    await run('sizes.save', { id: size(30), volumeMilli: 30 * ML, deductBottle: false, isActive: true })
    await run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'Échange', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] })
    expect(await quantity(bottle.id)).toBe(9 * ML)
  })

  it('blocks the sale when there is not enough stock, all sizes together', async () => {
    const { run, refused, cart, variant, quantity, itemOf, products, paths } = await shop(['Musk Velvet'], 100 * ML)
    const content = cart([{ variantId: variant(0, 50) }, { variantId: variant(0, 30), quantity: 2 }])
    const quote = await run('sales.quote', content)
    expect(quote.problems).toEqual(['Stock insuffisant pour Musk Velvet : il reste 100\u00a0ml, il en faut 110\u00a0ml.'])
    expect((await refused('sales.create', { ...content, clientRef: ref(), expectedTotal: quote.total, receivedMillimes: null })).code).toBe('CONFLICT')
    expect(await quantity(itemOf(products[0]!.id))).toBe(100 * ML)
    expect(count(paths.database, 'sales')).toBe(0)
  })

  it('records a double click once', async () => {
    const { run, cart, variant, quantity, itemOf, products } = await shop()
    const input = { ...cart([{ variantId: variant(0) }]), clientRef: ref(), expectedTotal: 45 * DT, receivedMillimes: 50 * DT }
    const first = await run('sales.create', input)
    expect((await run('sales.create', input)).id).toBe(first.id)
    expect(first.receivedMillimes).toBe(50 * DT)
    expect(await quantity(itemOf(products[0]!.id))).toBe(970 * ML)
    expect((await run('sales.list', {})).entries).toHaveLength(1)
  })

  it('saves nothing at all when recording is interrupted', async () => {
    const { app, refused, run, cart, variant, customer, activateLoyalty, quantity, itemOf, products, paths } = await shop()
    await activateLoyalty()
    const customerId = await customer()
    // The payment, written last, fails as it would on a full disk.
    const other = connect(paths.database)
    other.sqlite.exec("create trigger broken before insert on payments begin select raise(abort, 'disk full'); end")
    other.close()
    const input = { ...cart([{ variantId: variant(0) }], customerId), clientRef: ref(), expectedTotal: 45 * DT, receivedMillimes: null }
    expect((await refused('sales.create', input)).code).toBe('INTERNAL')
    for (const table of ['sales', 'sale_items', 'payments', 'loyalty_stamps', 'receipt_counters']) expect(count(paths.database, table), table).toBe(0)
    expect(await quantity(itemOf(products[0]!.id))).toBe(1000 * ML)

    const repair = connect(paths.database)
    repair.sqlite.exec('drop trigger broken')
    repair.close()
    expect((await run('sales.create', input)).number).toBe('2026-000001')
    app.close()
  })

  it('refuses a stale price, too little cash and a perfume withdrawn from sale', async () => {
    const { run, refused, cart, variant, products } = await shop()
    const input = { ...cart([{ variantId: variant(0) }]), clientRef: ref(), expectedTotal: 44 * DT, receivedMillimes: null }
    expect((await refused('sales.create', input)).message).toContain('45,000')
    expect((await refused('sales.create', { ...input, expectedTotal: 45 * DT, receivedMillimes: 40 * DT })).fields).toHaveProperty('receivedMillimes')
    await run('products.setActive', { id: products[0]!.id, isActive: false })
    expect((await refused('sales.create', { ...input, expectedTotal: 45 * DT })).message).toContain("n'est plus en vente")
    expect((await run('sales.catalog', undefined)).products.map((p) => p.name)).not.toContain('Musk Velvet')
  })

  it('numbers receipts by year without gaps and dates them locally', async () => {
    const { sell, variant, clock } = await shop()
    clock.now = new Date(2026, 11, 31, 23, 59)
    expect(await sell([{ variantId: variant(0) }])).toMatchObject({ number: '2026-000001', businessDate: '2026-12-31' })
    clock.now = new Date(2027, 0, 1, 0, 5)
    expect(await sell([{ variantId: variant(0) }])).toMatchObject({ number: '2027-000001', businessDate: '2027-01-01' })
    expect((await sell([{ variantId: variant(0) }])).number).toBe('2027-000002')
  })

  it('keeps the name and price of the day on past receipts', async () => {
    const { run, sell, variant, products, size } = await shop(['Musk Velvet'])
    const { id } = await sell([{ variantId: variant(0) }])
    await run('products.save', {
      id: products[0]!.id, name: 'Musk Intense', code: '', brand: '', category: '', description: '', imageId: null, loyaltyEligible: true,
      thresholdMilli: null, prices: [{ sizeId: size(30), priceMillimes: 60 * DT }]
    })
    expect((await run('sales.get', { id })).items[0]).toMatchObject({ productName: 'Musk Velvet', unitPrice: 45 * DT })
  })
})

describe('discounts, as the administrator decides', () => {
  const seller = async () => {
    const boutique = await shop()
    await employee(boutique, 'sami', ['sales.create', 'sales.view'], 2)
    return boutique
  }

  it('gives sellers no discount until a limit is set', async () => {
    const { run, setRules, cart, variant } = await seller()
    const discounted = cart([{ variantId: variant(0), discount: { kind: 'percent', value: 1000 } }])
    expect((await run('sales.quote', discounted, 2)).problems).toEqual(["Vous n'êtes pas autorisé à faire une remise."])
    expect((await run('sales.quote', discounted, WINDOW)).problems).toEqual([])
    await setRules({ discountMaxPercent: 10 })
    expect((await run('sales.quote', discounted, 2)).problems).toEqual([])
    const more = cart([{ variantId: variant(0), discount: { kind: 'percent', value: 500 } }], null, { kind: 'percent', value: 1000 })
    expect((await run('sales.quote', more, 2)).problems).toEqual(['Remise trop élevée : 10 % maximum.'])
  })

  it('can be limited to articles or to the total', async () => {
    const { run, setRules, cart, variant } = await shop()
    const byLine = cart([{ variantId: variant(0), discount: { kind: 'amount', value: DT } }])
    const onTotal = cart([{ variantId: variant(0) }], null, { kind: 'amount', value: DT })
    await setRules({ discountScope: 'sale' })
    expect((await run('sales.quote', byLine)).problems).toHaveLength(1)
    expect((await run('sales.quote', onTotal)).problems).toHaveLength(0)
    await setRules({ discountScope: 'line' })
    expect((await run('sales.quote', byLine)).problems).toHaveLength(0)
    expect((await run('sales.quote', onTotal)).problems).toHaveLength(1)
  })
})

describe('refunds', () => {
  it('lets the boutique choose between return to stock and loss', async () => {
    const { run, refused, sell, variant, quantity, itemOf, products, setRules } = await shop()
    await setRules({ discountMaxPercent: 100 })
    const sale = await sell([{ variantId: variant(0), quantity: 3 }], null, { kind: 'amount', value: 35 * DT })
    const back = (n: number, restock: boolean) => ({
      clientRef: ref(), saleId: sale.id, reason: 'Allergie', lines: [{ saleItemId: sale.items[0]!.id, quantity: n, restock }]
    })
    const first = await run('sales.refund', back(1, true))
    expect(first).toMatchObject({ status: 'partially_refunded', refundedMillimes: 33_333 })
    expect(await quantity(itemOf(products[0]!.id))).toBe(940 * ML)
    expect((await refused('sales.refund', back(3, true))).message).toContain('2 flacon(s) au plus')
    const last = await run('sales.refund', back(2, false))
    expect(last).toMatchObject({ status: 'refunded', refundedMillimes: 100 * DT })
    expect(await quantity(itemOf(products[0]!.id))).toBe(940 * ML)
    expect((await refused('sales.refund', back(1, true))).code).toBe('INVALID_STATE')
  })

  it('counts what came back article by article', async () => {
    const { run, refused, sell, variant } = await shop()
    // Earlier refunds, so that refund and article numbers no longer match.
    const other = await sell([{ variantId: variant(4), quantity: 3 }])
    const back = (sale: typeof other, index: number, quantity: number) => ({
      clientRef: ref(), saleId: sale.id, reason: 'x', lines: [{ saleItemId: sale.items[index]!.id, quantity, restock: true }]
    })
    await run('sales.refund', back(other, 0, 1))
    await run('sales.refund', back(other, 0, 1))
    const sale = await sell([{ variantId: variant(0), quantity: 2 }, { variantId: variant(1), quantity: 2 }, { variantId: variant(2, 50) }])
    const after = await run('sales.refund', back(sale, 1, 1))
    expect(after.items.map((i) => i.returned)).toEqual([0, 1, 0])
    expect((await run('sales.get', { id: other.id })).items.map((i) => i.returned)).toEqual([2])
    expect(await run('sales.refund', back(sale, 0, 2))).toMatchObject({ refundedMillimes: 135 * DT, status: 'partially_refunded' })
    expect((await refused('sales.refund', back(sale, 1, 2))).message).toContain('1 flacon(s) au plus')
    const end = await run('sales.refund', { ...back(sale, 1, 1), lines: [back(sale, 1, 1).lines[0]!, back(sale, 2, 1).lines[0]!] })
    expect(end).toMatchObject({ status: 'refunded', refundedMillimes: end.totalMillimes })
  })

  it('is recorded once, needs the right, and respects the time limit', async () => {
    const boutique = await shop()
    const { run, refused, sell, variant, setRules, clock } = boutique
    await employee(boutique, 'sami', ['sales.create', 'sales.view'], 2)
    const sale = await sell([{ variantId: variant(0), quantity: 2 }])
    const input = { clientRef: ref(), saleId: sale.id, reason: 'Erreur', lines: [{ saleItemId: sale.items[0]!.id, quantity: 1, restock: true }] }
    expect((await refused('sales.refund', input, 2)).code).toBe('FORBIDDEN')
    await run('sales.refund', input)
    expect((await run('sales.refund', input)).refunds).toHaveLength(1)
    await setRules({ refundMaxDays: 7 })
    clock.now = new Date(2026, 11, 31, 20, 0)
    expect((await run('sales.get', { id: sale.id })).refundBlocked).toBeNull()
    clock.now = new Date(2027, 0, 1, 9, 0)
    expect((await refused('sales.refund', { ...input, clientRef: ref() })).message).toContain('7 jour(s)')
  })

  it('cannot exceed what was sold, even by editing the database', async () => {
    const { app, paths, run, sell, variant } = await shop()
    const sale = await sell([{ variantId: variant(0), quantity: 2 }])
    const saleItemId = sale.items[0]!.id
    await run('sales.refund', { clientRef: ref(), saleId: sale.id, reason: 'x', lines: [{ saleItemId, quantity: 1, restock: true }] })
    app.close()
    const { sqlite, close } = connect(paths.database)
    const insert = sqlite.prepare('insert into sale_refund_lines (refund_id, sale_item_id, quantity, amount_millimes, restocked) values (1, ?, ?, 0, 0)')
    expect(() => insert.run(saleItemId, 2)).toThrow(/more returned than sold/)
    close()
  })

  it('cannot be aimed at another sale', async () => {
    const { refused, sell, variant } = await shop()
    const [a, b] = [await sell([{ variantId: variant(0) }]), await sell([{ variantId: variant(1) }])]
    expect((await refused('sales.refund', {
      clientRef: ref(), saleId: a.id, reason: 'x', lines: [{ saleItemId: b.items[0]!.id, quantity: 1, restock: true }]
    })).code).toBe('NOT_FOUND')
  })
})

describe('customers', () => {
  it('recognises a phone number however it is written', async () => {
    const { run, refused } = await shop([])
    await run('customers.save', { fullName: 'Sarah Démo', phone: '98 123 456', email: '', notes: '' })
    const error = await refused('customers.save', { fullName: 'Autre Démo', phone: '+216 98-123-456', email: '', notes: '' })
    expect(error.fields).toEqual({ phone: 'Déjà utilisé par Sarah Démo' })
    await run('customers.save', { fullName: 'Sans Téléphone', phone: '', email: '', notes: '' })
    await run('customers.save', { fullName: 'Sans Téléphone Deux', phone: '', email: '', notes: '' })
  })

  it('marks as VIP whoever the boutique decides, and writes it down', async () => {
    const { run, customer } = await shop([])
    const id = await customer('Sarah Démo', '98 123 456')
    const vip = async () => (await run('customers.list', undefined)).map((c) => c.isVip)
    expect(await vip()).toEqual([false])
    await run('customers.save', { id, fullName: 'Sarah Démo', phone: '98 123 456', email: '', notes: '', isVip: true })
    expect(await vip()).toEqual([true])
    const { entries } = await run('audit.list', { domain: 'customer' })
    expect(entries[0]).toMatchObject({ action: 'customer.updated', before: { vip: false }, after: { vip: true } })
  })

  it('ranks from real purchases, refunds deducted', async () => {
    const { run, sell, customer, variant } = await shop()
    const [a, b] = [await customer('Aya Démo', '1'), await customer('Badr Démo', '2')]
    const big = await sell([{ variantId: variant(0, 50), quantity: 2 }, { variantId: variant(1) }], a)
    await sell([{ variantId: variant(0, 50) }], b)
    expect((await run('customers.list', undefined)).map((c) => [c.fullName, c.spentMillimes / DT])).toEqual([['Aya Démo', 185], ['Badr Démo', 70]])
    await run('sales.refund', { clientRef: ref(), saleId: big.id, reason: 'x', lines: [{ saleItemId: big.items[0]!.id, quantity: 2, restock: true }] })
    expect((await run('customers.list', undefined)).map((c) => [c.fullName, c.spentMillimes / DT])).toEqual([['Badr Démo', 70], ['Aya Démo', 45]])
    expect((await run('customers.get', { id: a })).favorites).toEqual([{ productId: expect.any(Number), name: 'Floral Dream', bottles: 1 }])
  })
})
