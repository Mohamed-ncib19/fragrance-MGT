import { eq, sql } from 'drizzle-orm'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import type { StockStatus } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { purchases, stockItems, stockMovements } from '../db/schema'

/** Quantity on hand of every item, always recomputed from the movements. */
export function stockLevels(q: Queryable): Map<number, number> {
  const rows = q
    .select({ itemId: stockMovements.itemId, total: sql<number>`sum(${stockMovements.quantityMilli})` })
    .from(stockMovements)
    .groupBy(stockMovements.itemId)
    .all()
  return new Map(rows.map((r) => [r.itemId, r.total]))
}

export function onHand(q: Queryable, itemId: number): number {
  return (
    q
      .select({ total: sql<number>`coalesce(sum(${stockMovements.quantityMilli}), 0)` })
      .from(stockMovements)
      .where(eq(stockMovements.itemId, itemId))
      .get()?.total ?? 0
  )
}

export const shortage = (item: { name: string; unit: 'ml' | 'g' | 'piece' }, have: number, need: number): string =>
  `Stock insuffisant pour ${item.name} : il reste ${formatQuantity(have, item.unit)}, il en faut ${formatQuantity(need, item.unit)}.`

/** The only way stock changes. Refuses to go below zero, with a clear message. */
export function move(tx: Tx, movement: typeof stockMovements.$inferInsert): void {
  if (movement.quantityMilli < 0) {
    const have = onHand(tx, movement.itemId)
    if (have + movement.quantityMilli < 0) {
      const item = tx.select().from(stockItems).where(eq(stockItems.id, movement.itemId)).get()
      throw new AppError('CONFLICT', shortage(item ?? { name: 'cet article', unit: 'piece' }, have, -movement.quantityMilli))
    }
  }
  tx.insert(stockMovements).values(movement).run()
}

interface Arrival {
  clientRef: string
  type: 'initial' | 'purchase'
  supplierId: number | null
  reference: string
  reason: string
  lines: { itemId: number; quantityMilli: number; costMillimes: number | null }[]
}

/** What enters the shop: one document and its movements. Returns the document. */
export function recordArrival(tx: Tx, at: { at: number; businessDate: string; userId: number }, arrival: Arrival): number {
  const { clientRef, supplierId, reference, type, reason, lines } = arrival
  const { id } = tx.insert(purchases).values({ clientRef, supplierId, reference, ...at }).returning({ id: purchases.id }).get()
  for (const line of lines) move(tx, { ...line, ...at, type, reason, purchaseId: id })
  return id
}

export const stockStatus = (quantity: number, threshold: number | null): StockStatus =>
  quantity <= 0 ? 'out' : threshold !== null && quantity <= threshold ? 'low' : 'ok'
