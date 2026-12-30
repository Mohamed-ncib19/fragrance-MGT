import { and, desc, eq, gte, isNull, lt, lte, ne, sql, type SQL } from 'drizzle-orm'
import { businessDate } from '@shared/dates'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import { nameKey } from '@shared/text'
import type { MovementPage, StockItem, Supplier } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import {
  bottleSizes, preparations, products, purchases, saleRefunds, sales, stockItems, stockMovements, suppliers, users
} from '../db/schema'
import { requireFeature, requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { emptyStock, move, recordArrival, recordStartingStock, stockLevels, stockStatus } from './ledger'

export function stockService({ db, now }: ServiceContext) {
  const readItems = (q: Queryable, id?: number): StockItem[] => {
    const levels = stockLevels(q)
    return q
      .select()
      .from(stockItems)
      .where(and(isNull(stockItems.deletedAt), id === undefined ? undefined : eq(stockItems.id, id)))
      .orderBy(stockItems.nameKey)
      .all()
      .map(({ id: itemId, kind, name, unit, thresholdMilli, productId, isActive }) => {
        const quantityMilli = levels.get(itemId) ?? 0
        return {
          id: itemId, kind, name, unit, quantityMilli, thresholdMilli, productId, isActive,
          status: stockStatus(quantityMilli, thresholdMilli)
        }
      })
  }

  const readItem = (q: Queryable, id: number): StockItem => {
    const [item] = readItems(q, id)
    if (!item) throw new AppError('NOT_FOUND', 'Article introuvable.')
    return item
  }

  const assertWhole = (item: StockItem, quantity: number): void => {
    if (item.unit === 'piece' && quantity % 1000 !== 0) {
      throw new AppError('VALIDATION', `${item.name} se compte en unités entières.`)
    }
  }

  const stamp = (actor: Actor) => ({ at: now().getTime(), businessDate: businessDate(now()), userId: actor.id })

  return {
    listItems(actor: Actor): StockItem[] {
      requirePermission(actor, 'stock.view')
      const items = readItems(db.orm)
      return actor.features.has('supplies') ? items : items.filter((item) => item.kind === 'perfume')
    },

    saveItem(actor: Actor, input: ParsedInputOf<'stock.saveItem'>): StockItem {
      requirePermission(actor, 'stock.create')
      requireFeature(actor, 'supplies')
      const startsWith = input.initialStockMilli
      if (startsWith !== null && input.id !== undefined) {
        throw new AppError('INVALID_STATE', 'Le stock de cet article change par une entrée ou un comptage.')
      }
      return db.write((tx) => {
        const before = input.id === undefined ? null : readItem(tx, input.id)
        if (before?.kind === 'perfume') throw new AppError('INVALID_STATE', 'Ce parfum se modifie dans « Parfums ».')
        const key = nameKey(input.name)
        const twin = tx
          .select({ id: stockItems.id })
          .from(stockItems)
          .where(and(eq(stockItems.kind, input.kind), eq(stockItems.nameKey, key), ne(stockItems.id, before?.id ?? 0), isNull(stockItems.deletedAt)))
          .get()
        if (twin) throw new AppError('CONFLICT', 'Cet article existe déjà.', { name: 'Déjà utilisé' })
        // Past movements are expressed in the item's unit.
        const used = before && tx.select({ id: stockMovements.id }).from(stockMovements).where(eq(stockMovements.itemId, before.id)).limit(1).get()
        if (used && (before.unit !== input.unit || before.kind !== input.kind)) {
          throw new AppError('INVALID_STATE', "Cet article a déjà des mouvements : son type et son unité ne changent plus.", {
            unit: 'Ne peut plus changer'
          })
        }
        const at = now().getTime()
        const values = {
          kind: input.kind, name: input.name, nameKey: key, unit: input.unit, thresholdMilli: input.thresholdMilli, updatedAt: at
        }
        const id = before
          ? (tx.update(stockItems).set(values).where(eq(stockItems.id, before.id)).run(), before.id)
          : tx.insert(stockItems).values({ ...values, isActive: true, createdAt: at }).returning({ id: stockItems.id }).get().id
        const saved = readItem(tx, id)
        if (startsWith !== null) {
          assertWhole(saved, startsWith)
          recordStartingStock(tx, actor, now(), saved, startsWith)
        }
        const after = readItem(tx, id)
        const trace = (i: StockItem) => ({
          nom: i.name, unite: i.unit, seuil: i.thresholdMilli === null ? '' : formatQuantity(i.thresholdMilli, i.unit)
        })
        recordAudit(tx, {
          at: now(), actor, action: before ? 'stock.item_updated' : 'stock.item_created',
          entity: { type: 'stock_item', id, label: after.name }, ...(before && { before: trace(before) }), after: trace(after)
        })
        return after
      })
    },

    setItemActive(actor: Actor, input: ParsedInputOf<'stock.setItemActive'>): StockItem {
      requirePermission(actor, 'stock.create')
      requireFeature(actor, 'supplies')
      return db.write((tx) => {
        const item = readItem(tx, input.id)
        if (item.kind === 'perfume') throw new AppError('INVALID_STATE', 'Ce parfum se modifie dans « Parfums ».')
        if (!input.isActive && item.quantityMilli > 0) {
          throw new AppError('INVALID_STATE', `Il reste ${formatQuantity(item.quantityMilli, item.unit)} en stock. Sortez-les d'abord.`)
        }
        tx.update(stockItems).set({ isActive: input.isActive, updatedAt: now().getTime() }).where(eq(stockItems.id, item.id)).run()
        recordAudit(tx, {
          at: now(), actor, action: input.isActive ? 'stock.item_activated' : 'stock.item_deactivated',
          entity: { type: 'stock_item', id: item.id, label: item.name }
        })
        return readItem(tx, item.id)
      })
    },

    removeItem(actor: Actor, id: number): void {
      requirePermission(actor, 'stock.create')
      requireFeature(actor, 'supplies')
      db.write((tx) => {
        const item = readItem(tx, id)
        if (item.kind === 'perfume') throw new AppError('INVALID_STATE', 'Ce parfum se supprime dans « Parfums et stock ».')
        const size = tx.select().from(bottleSizes).where(and(eq(bottleSizes.bottleItemId, id), eq(bottleSizes.deductBottle, true))).get()
        if (size) {
          const volume = formatQuantity(size.volumeMilli, 'ml')
          throw new AppError('INVALID_STATE', `${item.name} est retiré du stock à chaque vente de ${volume}. Arrêtez d'abord ce suivi dans « Volumes des flacons ».`)
        }
        const emptied = emptyStock(tx, actor, now(), item, 'Article supprimé')
        tx.update(stockItems).set({ isActive: false, updatedAt: now().getTime(), deletedAt: now().getTime() }).where(eq(stockItems.id, id)).run()
        recordAudit(tx, {
          at: now(), actor, action: 'stock.item_removed', entity: { type: 'stock_item', id, label: item.name }, before: { nom: item.name, ...emptied }
        })
      })
    },

    /** Delivery or opening stock: every line enters, or none does. */
    receive(actor: Actor, input: ParsedInputOf<'stock.receive'>): void {
      requirePermission(actor, 'stock.create')
      db.write((tx) => {
        if (tx.select({ id: purchases.id }).from(purchases).where(eq(purchases.clientRef, input.clientRef)).get()) return
        if (input.date > businessDate(now())) throw new AppError('VALIDATION', 'La date est dans le futur.', { date: 'Date future' })
        const supplier = input.supplierId === null ? null : tx.select().from(suppliers).where(and(eq(suppliers.id, input.supplierId), isNull(suppliers.deletedAt))).get()
        if (supplier === undefined) throw new AppError('NOT_FOUND', "Ce fournisseur n'existe plus.", { supplierId: 'Choisissez-en un autre' })
        const at = { ...stamp(actor), businessDate: input.date }
        const reason = input.type === 'initial' ? 'Stock de départ' : input.reference ? `Achat ${input.reference}` : 'Achat'
        const lines = input.lines.map((line) => {
          const item = readItem(tx, line.itemId)
          assertWhole(item, line.quantityMilli)
          return `${item.name} : ${formatQuantity(line.quantityMilli, item.unit)}`
        })
        const id = recordArrival(tx, at, { ...input, reason })
        recordAudit(tx, {
          at: now(), actor, action: 'stock.received', entity: { type: 'purchase', id, label: supplier?.name ?? reason },
          after: { articles: lines.join(', '), date: input.date }
        })
      })
    },

    /** Blending: what was really used goes out, what was really obtained comes in. */
    prepare(actor: Actor, input: ParsedInputOf<'stock.prepare'>): void {
      requirePermission(actor, 'stock.create')
      requireFeature(actor, 'supplies')
      db.write((tx) => {
        if (tx.select({ id: preparations.id }).from(preparations).where(eq(preparations.clientRef, input.clientRef)).get()) return
        const product = tx.select().from(products).where(and(eq(products.id, input.productId), isNull(products.deletedAt))).get()
        const target = tx.select().from(stockItems).where(eq(stockItems.productId, input.productId)).get()
        if (!product || !target) throw new AppError('NOT_FOUND', 'Parfum introuvable.', { productId: 'Choisissez un parfum' })
        if (input.lines.some((l) => l.itemId === target.id)) {
          throw new AppError('VALIDATION', 'Un parfum ne peut pas servir à se préparer lui-même.')
        }
        const at = stamp(actor)
        const { id } = tx
          .insert(preparations)
          .values({ clientRef: input.clientRef, productId: product.id, producedMilli: input.producedMilli, note: input.note, ...at })
          .returning({ id: preparations.id })
          .get()
        const reason = `Préparation de ${product.name}`
        const used = input.lines.map((line) => {
          const item = readItem(tx, line.itemId)
          assertWhole(item, line.quantityMilli)
          move(tx, { itemId: item.id, quantityMilli: -line.quantityMilli, type: 'preparation_out', reason, preparationId: id, ...at })
          return `${item.name} : ${formatQuantity(line.quantityMilli, item.unit)}`
        })
        move(tx, { itemId: target.id, quantityMilli: input.producedMilli, type: 'preparation_in', reason, preparationId: id, ...at })
        recordAudit(tx, {
          at: now(), actor, action: 'stock.prepared', entity: { type: 'preparation', id, label: product.name },
          after: { obtenu: formatQuantity(input.producedMilli, 'ml'), utilise: used.join(', ') }
        })
      })
    },

    /** A count never replaces the quantity: it records the difference. */
    adjust(actor: Actor, input: ParsedInputOf<'stock.adjust'>): StockItem {
      requirePermission(actor, 'stock.adjust')
      return db.write((tx) => {
        const item = readItem(tx, input.itemId)
        assertWhole(item, input.countedMilli)
        if (item.quantityMilli !== input.expectedMilli) {
          throw new AppError('CONFLICT', `Le stock de ${item.name} a changé pendant la saisie : ${formatQuantity(item.quantityMilli, item.unit)}. Vérifiez votre comptage.`)
        }
        const difference = input.countedMilli - item.quantityMilli
        if (difference === 0) throw new AppError('VALIDATION', 'Le stock correspond déjà à votre comptage.', { countedMilli: 'Aucun écart' })
        move(tx, { itemId: item.id, quantityMilli: difference, type: 'adjustment', reason: input.reason, ...stamp(actor) })
        recordAudit(tx, {
          at: now(), actor, action: 'stock.adjusted', entity: { type: 'stock_item', id: item.id, label: item.name },
          before: { quantite: formatQuantity(item.quantityMilli, item.unit) },
          after: { quantite: formatQuantity(input.countedMilli, item.unit), raison: input.reason }
        })
        return readItem(tx, item.id)
      })
    },

    withdraw(actor: Actor, input: ParsedInputOf<'stock.withdraw'>): StockItem {
      requirePermission(actor, 'stock.adjust')
      return db.write((tx) => {
        const item = readItem(tx, input.itemId)
        if (tx.select({ id: stockMovements.id }).from(stockMovements).where(eq(stockMovements.clientRef, input.clientRef)).get()) return item
        assertWhole(item, input.quantityMilli)
        move(tx, {
          itemId: item.id, quantityMilli: -input.quantityMilli, type: input.type, reason: input.reason,
          clientRef: input.clientRef, ...stamp(actor)
        })
        recordAudit(tx, {
          at: now(), actor, action: input.type === 'loss' ? 'stock.lost' : 'stock.used',
          entity: { type: 'stock_item', id: item.id, label: item.name },
          after: { quantite: formatQuantity(input.quantityMilli, item.unit), raison: input.reason }
        })
        return readItem(tx, item.id)
      })
    },

    movements(actor: Actor, query: ParsedInputOf<'stock.movements'>): MovementPage {
      requirePermission(actor, 'stock.view')
      const filters: SQL[] = []
      if (query.itemId) filters.push(eq(stockMovements.itemId, query.itemId))
      if (query.type) filters.push(eq(stockMovements.type, query.type))
      if (query.from) filters.push(gte(stockMovements.businessDate, query.from))
      if (query.to) filters.push(lte(stockMovements.businessDate, query.to))
      if (query.beforeId) filters.push(lt(stockMovements.id, query.beforeId))
      const rows = db.orm
        .select({
          id: stockMovements.id, at: stockMovements.at, businessDate: stockMovements.businessDate, itemId: stockItems.id,
          itemName: stockItems.name, unit: stockItems.unit, type: stockMovements.type,
          quantityMilli: stockMovements.quantityMilli, reason: stockMovements.reason, userName: users.fullName,
          source: sql<string | null>`coalesce(${sales.number}, ${suppliers.name})`, costMillimes: stockMovements.costMillimes
        })
        .from(stockMovements)
        .innerJoin(stockItems, eq(stockItems.id, stockMovements.itemId))
        .innerJoin(users, eq(users.id, stockMovements.userId))
        .leftJoin(purchases, eq(purchases.id, stockMovements.purchaseId))
        .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
        .leftJoin(saleRefunds, eq(saleRefunds.id, stockMovements.refundId))
        .leftJoin(sales, eq(sales.id, sql`coalesce(${stockMovements.saleId}, ${saleRefunds.saleId})`))
        .where(and(...filters))
        .orderBy(desc(stockMovements.id))
        .limit(query.limit + 1)
        .all()
      const seesCosts = actor.permissions.has('finance.view')
      const entries = rows.slice(0, query.limit).map((row) => (seesCosts ? row : { ...row, costMillimes: null }))
      return { entries, nextBeforeId: rows.length > query.limit ? (entries.at(-1)?.id ?? null) : null }
    },

    listSuppliers(actor: Actor): Supplier[] {
      requirePermission(actor, 'stock.view')
      return db.orm
        .select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone, notes: suppliers.notes })
        .from(suppliers)
        .where(isNull(suppliers.deletedAt))
        .orderBy(suppliers.nameKey)
        .all()
    },

    saveSupplier(actor: Actor, input: ParsedInputOf<'suppliers.save'>): Supplier {
      requirePermission(actor, 'stock.create')
      return db.write((tx: Tx) => {
        const { id: inputId, ...values } = input
        const key = nameKey(input.name)
        if (tx.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.nameKey, key), ne(suppliers.id, inputId ?? 0), isNull(suppliers.deletedAt))).get()) {
          throw new AppError('CONFLICT', 'Ce fournisseur existe déjà.', { name: 'Déjà utilisé' })
        }
        const before = inputId === undefined ? null : tx.select().from(suppliers).where(and(eq(suppliers.id, inputId), isNull(suppliers.deletedAt))).get()
        if (before === undefined) throw new AppError('NOT_FOUND', 'Fournisseur introuvable.')
        const id = before
          ? (tx.update(suppliers).set({ ...values, nameKey: key }).where(eq(suppliers.id, before.id)).run(), before.id)
          : tx.insert(suppliers).values({ ...values, nameKey: key }).returning({ id: suppliers.id }).get().id
        recordAudit(tx, {
          at: now(), actor, action: before ? 'supplier.updated' : 'supplier.created',
          entity: { type: 'supplier', id, label: input.name },
          ...(before && { before: { nom: before.name, phone: before.phone } }), after: { nom: input.name, phone: input.phone }
        })
        return { id, ...values }
      })
    },

    /** Past purchases keep the name. */
    removeSupplier(actor: Actor, id: number): void {
      requirePermission(actor, 'stock.create')
      db.write((tx) => {
        const supplier = tx.select().from(suppliers).where(and(eq(suppliers.id, id), isNull(suppliers.deletedAt))).get()
        if (!supplier) throw new AppError('NOT_FOUND', 'Fournisseur introuvable.')
        tx.update(suppliers).set({ deletedAt: now().getTime() }).where(eq(suppliers.id, id)).run()
        recordAudit(tx, {
          at: now(), actor, action: 'supplier.removed', entity: { type: 'supplier', id, label: supplier.name },
          before: { nom: supplier.name, phone: supplier.phone }
        })
      })
    }
  }
}
