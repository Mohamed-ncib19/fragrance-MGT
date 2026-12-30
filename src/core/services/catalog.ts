import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { formatMoney } from '@shared/money'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import { nameKey } from '@shared/text'
import type { BottleSize, ProductSummary } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { attachments, bottleSizes, categories, products, productVariants, stockItems, variantCosts } from '../db/schema'
import { requireFeature, requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { declareCosts, type DeclaredCost } from './costs'
import { emptyStock, recordStartingStock, stockLevels, stockStatus } from './ledger'
import { readSettings } from './settings'

const seesCosts = (actor: Actor): boolean => actor.permissions.has('finance.view') && actor.features.has('finance')

/** Perfumes, bottle sizes and prices. Costs only for those allowed to see them. */
export function readProducts(q: Queryable, withCosts: boolean, id?: number): ProductSummary[] {
  const levels = stockLevels(q)
  // In order of declaration: the last one wins.
  const costs = new Map(
    withCosts ? q.select().from(variantCosts).orderBy(variantCosts.id).all().map((c) => [c.variantId, c.costMillimes]) : []
  )
  const sizes = new Map(q.select().from(bottleSizes).all().map((s) => [s.id, s]))
  const pricesOf = new Map<number, (typeof productVariants.$inferSelect)[]>()
  for (const v of q.select().from(productVariants).where(eq(productVariants.isActive, true)).all()) {
    pricesOf.set(v.productId, [...(pricesOf.get(v.productId) ?? []), v])
  }
  return q
    .select({ product: products, category: categories.name, item: stockItems })
    .from(products)
    .innerJoin(stockItems, eq(stockItems.productId, products.id))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(isNull(products.deletedAt), id === undefined ? undefined : eq(products.id, id)))
    .orderBy(sql`${products.isActive} desc`, products.nameKey)
    .all()
    .map(({ product, category, item }) => {
      const stock = levels.get(item.id) ?? 0
      const prices = (pricesOf.get(product.id) ?? [])
        .flatMap((v) => {
          const size = sizes.get(v.sizeId)
          if (!size?.isActive) return []
          const byPerfume = Math.floor(stock / size.volumeMilli)
          const byBottle = size.deductBottle && size.bottleItemId ? Math.floor((levels.get(size.bottleItemId) ?? 0) / 1000) : Infinity
          return [{
            variantId: v.id, sizeId: size.id, volumeMilli: size.volumeMilli, priceMillimes: v.priceMillimes,
            costMillimes: costs.get(v.id) ?? null, available: Math.max(0, Math.min(byPerfume, byBottle))
          }]
        })
        .sort((a, b) => a.volumeMilli - b.volumeMilli)
      const status = stockStatus(stock, item.thresholdMilli)
      // Not even one small bottle left: worth a warning whatever the threshold.
      const short = prices.length > 0 && stock < prices[0]!.volumeMilli
      return {
        id: product.id, code: product.code, name: product.name, brand: product.brand, category: category ?? '',
        description: product.description, imageId: product.imageId, isActive: product.isActive,
        loyaltyEligible: product.loyaltyEligible, stockMilli: stock, thresholdMilli: item.thresholdMilli,
        status: status === 'ok' && short ? 'low' : status, prices
      }
    })
}

const oneProduct = (q: Queryable, actor: Actor, id: number): ProductSummary => {
  const [product] = readProducts(q, seesCosts(actor), id)
  if (!product) throw new AppError('NOT_FOUND', 'Parfum introuvable.')
  return product
}

export function catalogService({ db, now }: ServiceContext) {
  const readSizes = (q: Queryable, id?: number): BottleSize[] =>
    q
      .select()
      .from(bottleSizes)
      .where(and(isNull(bottleSizes.deletedAt), id === undefined ? undefined : eq(bottleSizes.id, id)))
      .orderBy(bottleSizes.volumeMilli)
      .all()
      .map(({ id: sizeId, volumeMilli, deductBottle, isActive }) => ({
        id: sizeId, volumeMilli, deductBottle, isActive,
        isUsed: !!q.select({ id: productVariants.id }).from(productVariants).where(eq(productVariants.sizeId, sizeId)).limit(1).get()
      }))

  /** The stock article holding the empty bottles of a size. */
  const bottleItem = (tx: Tx, volumeMilli: number): number => {
    const name = `Flacon ${formatQuantity(volumeMilli, 'ml')}`
    const known = tx
      .select({ id: stockItems.id })
      .from(stockItems)
      .where(and(eq(stockItems.kind, 'bottle'), eq(stockItems.nameKey, nameKey(name)), isNull(stockItems.deletedAt)))
      .get()
    if (known) {
      tx.update(stockItems).set({ isActive: true }).where(eq(stockItems.id, known.id)).run()
      return known.id
    }
    const at = now().getTime()
    return tx
      .insert(stockItems)
      .values({
        kind: 'bottle', name, nameKey: nameKey(name), unit: 'piece', isActive: true,
        thresholdMilli: readSettings(tx).lowStockDefault * 1000, createdAt: at, updatedAt: at
      })
      .returning({ id: stockItems.id })
      .get().id
  }

  const categoryId = (tx: Tx, name: string): number | null => {
    if (!name) return null
    const key = nameKey(name)
    const known = tx.select({ id: categories.id }).from(categories).where(eq(categories.nameKey, key)).get()
    return (known ?? tx.insert(categories).values({ name, nameKey: key }).returning({ id: categories.id }).get()).id
  }

  const trace = (tx: Tx, product: ProductSummary) => {
    const { currency } = readSettings(tx)
    return {
      nom: product.name, code: product.code, marque: product.brand, categorie: product.category,
      description: product.description, image: product.imageId !== null, fidelite: product.loyaltyEligible,
      seuil: product.thresholdMilli === null ? '' : formatQuantity(product.thresholdMilli, 'ml'),
      prix: product.prices.map((p) => `${formatQuantity(p.volumeMilli, 'ml')} à ${formatMoney(p.priceMillimes, currency)}`).join(', ')
    }
  }

  return {
    listSizes: (): BottleSize[] => readSizes(db.orm),

    saveSize(actor: Actor, input: ParsedInputOf<'sizes.save'>): BottleSize {
      requirePermission(actor, 'products.manage')
      if (input.deductBottle) requireFeature(actor, 'supplies')
      return db.write((tx) => {
        const twin = tx
          .select({ id: bottleSizes.id })
          .from(bottleSizes)
          .where(and(eq(bottleSizes.volumeMilli, input.volumeMilli), ne(bottleSizes.id, input.id ?? 0), isNull(bottleSizes.deletedAt)))
          .get()
        if (twin) throw new AppError('CONFLICT', 'Ce volume existe déjà.', { volumeMilli: 'Déjà utilisé' })

        const before = input.id === undefined ? null : readSizes(tx, input.id)[0]
        if (before === undefined) throw new AppError('NOT_FOUND', "Ce volume n'existe plus.")
        if (before?.isUsed && before.volumeMilli !== input.volumeMilli) {
          throw new AppError('INVALID_STATE', 'Ce volume est déjà utilisé par des parfums. Créez-en un nouveau.', {
            volumeMilli: 'Ne peut plus changer'
          })
        }
        const values = {
          volumeMilli: input.volumeMilli, deductBottle: input.deductBottle, isActive: input.isActive,
          ...(input.deductBottle && { bottleItemId: bottleItem(tx, input.volumeMilli) })
        }
        const id = before
          ? (tx.update(bottleSizes).set(values).where(eq(bottleSizes.id, before.id)).run(), before.id)
          : tx.insert(bottleSizes).values(values).returning({ id: bottleSizes.id }).get().id
        const after = readSizes(tx, id)[0]!
        const label = (s: BottleSize) => ({ volume: formatQuantity(s.volumeMilli, 'ml'), retire_flacon: s.deductBottle, actif: s.isActive })
        recordAudit(tx, {
          at: now(), actor, action: before ? 'size.updated' : 'size.created',
          entity: { type: 'size', id, label: formatQuantity(after.volumeMilli, 'ml') },
          ...(before && { before: label(before) }), after: label(after)
        })
        return after
      })
    },

    removeSize(actor: Actor, id: number): void {
      requirePermission(actor, 'products.manage')
      db.write((tx) => {
        const [size] = readSizes(tx, id)
        if (!size) throw new AppError('NOT_FOUND', "Ce volume n'existe plus.")
        // Its prices go with it. Past sales keep their own volume and price.
        tx.update(productVariants).set({ isActive: false }).where(eq(productVariants.sizeId, id)).run()
        tx.update(bottleSizes).set({ isActive: false, deductBottle: false, deletedAt: now().getTime() }).where(eq(bottleSizes.id, id)).run()
        recordAudit(tx, {
          at: now(), actor, action: 'size.removed', entity: { type: 'size', id, label: formatQuantity(size.volumeMilli, 'ml') }
        })
      })
    },

    listProducts(actor: Actor): ProductSummary[] {
      requirePermission(actor, 'products.view')
      return readProducts(db.orm, seesCosts(actor))
    },

    saveProduct(actor: Actor, input: ParsedInputOf<'products.save'>): ProductSummary {
      requirePermission(actor, 'products.manage')
      const startsWith = input.initialStockMilli
      if (startsWith !== null) {
        requirePermission(actor, 'stock.create')
        if (input.id !== undefined) throw new AppError('INVALID_STATE', 'Le stock de ce parfum change par une entrée ou un comptage.')
      }
      return db.write((tx) => {
        const before = input.id === undefined ? null : oneProduct(tx, actor, input.id)
        const except = before?.id ?? 0
        const key = nameKey(input.name)
        if (tx.select({ id: products.id }).from(products).where(and(eq(products.nameKey, key), ne(products.id, except), isNull(products.deletedAt))).get()) {
          throw new AppError('CONFLICT', 'Un parfum porte déjà ce nom.', { name: 'Déjà utilisé' })
        }
        if (input.imageId !== null && !tx.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, input.imageId)).get()) {
          throw new AppError('VALIDATION', "L'image est introuvable. Choisissez-la de nouveau.")
        }
        const codeTaken = (code: string): boolean =>
          !!tx.select({ id: products.id }).from(products).where(and(eq(products.code, code), ne(products.id, except), isNull(products.deletedAt))).get()
        let code = input.code || before?.code || ''
        if (!code) {
          let n = (tx.select({ n: sql<number>`coalesce(max(${products.id}), 0)` }).from(products).get()?.n ?? 0) + 1
          while (codeTaken(`P${String(n).padStart(3, '0')}`)) n++
          code = `P${String(n).padStart(3, '0')}`
        } else if (codeTaken(code)) {
          throw new AppError('CONFLICT', 'Un parfum porte déjà ce code.', { code: 'Déjà utilisé' })
        }

        const at = now().getTime()
        const values = {
          code, name: input.name, nameKey: key, brand: input.brand, categoryId: categoryId(tx, input.category),
          description: input.description, imageId: input.imageId, loyaltyEligible: input.loyaltyEligible, updatedAt: at
        }
        let id: number
        if (before) {
          id = before.id
          tx.update(products).set(values).where(eq(products.id, id)).run()
          tx.update(stockItems)
            .set({ name: input.name, nameKey: key, thresholdMilli: input.thresholdMilli, updatedAt: at })
            .where(eq(stockItems.productId, id))
            .run()
        } else {
          id = tx.insert(products).values({ ...values, isActive: true, createdAt: at }).returning({ id: products.id }).get().id
          const item = tx
            .insert(stockItems)
            .values({
              kind: 'perfume', name: input.name, nameKey: key, unit: 'ml', thresholdMilli: input.thresholdMilli,
              productId: id, isActive: true, createdAt: at, updatedAt: at
            })
            .returning({ id: stockItems.id })
            .get()
          if (startsWith !== null) recordStartingStock(tx, actor, now(), { id: item.id, name: input.name, unit: 'ml' }, startsWith)
        }

        const known = new Map(tx.select().from(bottleSizes).where(isNull(bottleSizes.deletedAt)).all().map((s) => [s.id, s.volumeMilli]))
        const wanted = new Map(input.prices.map((p) => [p.sizeId, p]))
        for (const sizeId of wanted.keys()) if (!known.has(sizeId)) throw new AppError('NOT_FOUND', "Un volume choisi n'existe plus.")
        // A size no longer priced leaves the shop but stays in past sales. Sizes
        // withdrawn for every perfume are not on the form: their price is kept.
        for (const { sizeId } of before?.prices ?? []) {
          if (!wanted.has(sizeId)) {
            tx.update(productVariants)
              .set({ isActive: false })
              .where(and(eq(productVariants.productId, id), eq(productVariants.sizeId, sizeId)))
              .run()
          }
        }
        const costs: DeclaredCost[] = []
        for (const { sizeId, priceMillimes, costMillimes } of wanted.values()) {
          const { id: variantId } = tx
            .insert(productVariants)
            .values({ productId: id, sizeId, priceMillimes, isActive: true })
            .onConflictDoUpdate({
              target: [productVariants.productId, productVariants.sizeId], set: { priceMillimes, isActive: true }
            })
            .returning({ id: productVariants.id })
            .get()
          if (costMillimes !== null) costs.push({ variantId, volumeMilli: known.get(sizeId)!, costMillimes })
        }
        declareCosts(tx, actor, now(), { id, name: input.name }, costs, input.costsFrom)

        const after = oneProduct(tx, actor, id)
        recordAudit(tx, {
          at: now(), actor, action: before ? 'product.updated' : 'product.created',
          entity: { type: 'product', id, label: after.name },
          ...(before && { before: trace(tx, before) }), after: trace(tx, after)
        })
        return after
      })
    },

    setProductActive(actor: Actor, input: ParsedInputOf<'products.setActive'>): ProductSummary {
      requirePermission(actor, 'products.manage')
      return db.write((tx) => {
        const product = oneProduct(tx, actor, input.id)
        if (product.isActive === input.isActive) return product
        tx.update(products).set({ isActive: input.isActive, updatedAt: now().getTime() }).where(eq(products.id, input.id)).run()
        recordAudit(tx, {
          at: now(), actor, action: input.isActive ? 'product.activated' : 'product.deactivated',
          entity: { type: 'product', id: product.id, label: product.name }
        })
        return oneProduct(tx, actor, input.id)
      })
    },

    /** Gone from every list. Its past sales, receipts and figures stay as they are. */
    removeProduct(actor: Actor, id: number): void {
      requirePermission(actor, 'products.manage')
      db.write((tx) => {
        const product = oneProduct(tx, actor, id)
        const item = tx.select().from(stockItems).where(eq(stockItems.productId, id)).get()!
        const emptied = emptyStock(tx, actor, now(), item, 'Parfum supprimé')
        const gone = { isActive: false, updatedAt: now().getTime(), deletedAt: now().getTime() }
        tx.update(products).set(gone).where(eq(products.id, id)).run()
        tx.update(stockItems).set(gone).where(eq(stockItems.id, item.id)).run()
        recordAudit(tx, {
          at: now(), actor, action: 'product.removed', entity: { type: 'product', id, label: product.name },
          before: { ...trace(tx, product), ...emptied }
        })
      })
    }
  }
}
