import { desc, eq } from 'drizzle-orm'
import { businessDate } from '@shared/dates'
import { formatMoney } from '@shared/money'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import type { Tx } from '../db/connection'
import { variantCosts } from '../db/schema'
import { requireFeature, requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import { readSettings } from './settings'

/**
 * Cost of the variant `i` sold on the day `s.business_date`: the last one the
 * owner declared among those that apply on that day. Null when none was.
 */
export const COST_AT_SALE =
  '(select c.cost_millimes from variant_costs c where c.variant_id = i.variant_id and c.effective_from <= s.business_date order by c.id desc limit 1)'

/** The first cost declared also covers what was sold before it. */
const ALWAYS = '1970-01-01'

export interface DeclaredCost {
  variantId: number
  volumeMilli: number
  costMillimes: number
}

export function declareCosts(
  tx: Tx, actor: Actor, now: Date, product: { id: number; name: string }, costs: DeclaredCost[], from: string | undefined
): void {
  const today = businessDate(now)
  const effectiveFrom = from ?? today
  const changed = costs.flatMap((cost) => {
    const last = tx.select().from(variantCosts).where(eq(variantCosts.variantId, cost.variantId)).orderBy(desc(variantCosts.id)).limit(1).get()
    return last?.costMillimes === cost.costMillimes ? [] : [{ ...cost, isFirst: !last }]
  })
  if (changed.length === 0) return
  requirePermission(actor, 'finance.manage')
  requireFeature(actor, 'finance')
  if (effectiveFrom > today) throw new AppError('VALIDATION', 'La date des nouveaux coûts est dans le futur.', { costsFrom: 'Date future' })
  for (const { variantId, costMillimes, isFirst } of changed) {
    tx.insert(variantCosts)
      .values({ variantId, costMillimes, effectiveFrom: isFirst ? ALWAYS : effectiveFrom, at: now.getTime(), userId: actor.id })
      .run()
  }
  const { currency } = readSettings(tx)
  recordAudit(tx, {
    at: now, actor, action: 'cost.declared', entity: { type: 'product', id: product.id, label: product.name },
    after: {
      couts: changed.map((c) => `${formatQuantity(c.volumeMilli, 'ml')} : ${formatMoney(c.costMillimes, currency)}`).join(', '),
      ...(changed.some((c) => !c.isFirst) && { a_partir_du: effectiveFrom })
    }
  })
}
