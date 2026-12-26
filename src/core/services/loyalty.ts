import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { countRewards, stampsForReward, type Stamp } from '@shared/loyalty'
import { formatMoney } from '@shared/money'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import type { ListedRule, LoyaltyEvent, LoyaltyMember, LoyaltyProgress, LoyaltyRule } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { categories, customers, loyaltyRedemptions, loyaltyRules, loyaltyStamps, saleItems, sales } from '../db/schema'
import { requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import { readProducts } from './catalog'
import type { ServiceContext } from './context'
import { readSettings } from './settings'

const DAY = 86_400_000

export function readRules(q: Queryable, id?: number): LoyaltyRule[] {
  return q
    .select({ rule: loyaltyRules, categoryName: categories.name })
    .from(loyaltyRules)
    .leftJoin(categories, eq(categories.id, loyaltyRules.categoryId))
    .where(id === undefined ? undefined : eq(loyaltyRules.id, id))
    .orderBy(sql`${loyaltyRules.isActive} desc`, loyaltyRules.id)
    .all()
    .map(({ rule: { updatedAt: _updatedAt, ...rule }, categoryName }) => ({ ...rule, categoryName }))
}

export const activeRules = (q: Queryable): LoyaltyRule[] => readRules(q).filter((rule) => rule.isActive)

/** What a bought bottle must satisfy to count under a rule. */
export interface Purchase {
  productId: number
  categoryId: number | null
  volumeMilli: number
  unitPrice: number
  loyaltyEligible: boolean
  discounted: boolean
}

export const earnsStamp = (rule: LoyaltyRule, bottle: Purchase): boolean =>
  bottle.loyaltyEligible &&
  (rule.categoryId === null || rule.categoryId === bottle.categoryId) &&
  (rule.minVolumeMilli === null || bottle.volumeMilli >= rule.minVolumeMilli) &&
  (rule.countsDiscounted || !bottle.discounted)

/** Null when this bottle may be given away, otherwise the reason. */
export function rewardRefusal(rule: LoyaltyRule, bottle: Pick<Purchase, 'volumeMilli' | 'unitPrice'>, q: Queryable): string | null {
  if (rule.rewardLimit === 'any') return null
  if (rule.rewardMaxVolumeMilli !== null && bottle.volumeMilli > rule.rewardMaxVolumeMilli) {
    return `Le parfum offert ne peut pas dépasser ${formatQuantity(rule.rewardMaxVolumeMilli, 'ml')}.`
  }
  if (rule.rewardMaxPriceMillimes !== null && bottle.unitPrice > rule.rewardMaxPriceMillimes) {
    return `Le parfum offert ne peut pas dépasser ${formatMoney(rule.rewardMaxPriceMillimes, readSettings(q).currency)}.`
  }
  return rule.rewardLimit === 'undecided' ? "Le parfum offert n'est pas encore défini." : null
}

const oldest = (rule: LoyaltyRule, at: number): number => (rule.validityDays === null ? 0 : at - rule.validityDays * DAY)

export function openStamps(q: Queryable, rule: LoyaltyRule, customerId: number, at: number): Stamp[] {
  return q
    .select({ id: loyaltyStamps.id, productId: loyaltyStamps.productId, earnedAt: loyaltyStamps.earnedAt })
    .from(loyaltyStamps)
    .where(
      and(
        eq(loyaltyStamps.customerId, customerId), eq(loyaltyStamps.ruleId, rule.id), isNull(loyaltyStamps.cancelledAt),
        isNull(loyaltyStamps.redemptionId), gte(loyaltyStamps.earnedAt, oldest(rule, at))
      )
    )
    .all()
}

export const progressOf = (rule: LoyaltyRule, stamps: readonly Stamp[]): LoyaltyProgress => ({
  ruleId: rule.id, ruleName: rule.name, required: rule.requiredCount, distinct: rule.distinctPerfumes,
  ...countRewards(stamps, { required: rule.requiredCount, distinct: rule.distinctPerfumes })
})

/** Uses the stamps for one free bottle. Fails rather than give one too many. */
export function redeem(tx: Tx, rule: LoyaltyRule, customerId: number, saleItemId: number, at: number): void {
  const used = stampsForReward(openStamps(tx, rule, customerId, at), {
    required: rule.requiredCount, distinct: rule.distinctPerfumes
  })
  if (!used) throw new AppError('CONFLICT', `Pas encore assez d'achats pour « ${rule.name} ».`)
  const { id } = tx
    .insert(loyaltyRedemptions)
    .values({ ruleId: rule.id, customerId, saleItemId, at })
    .returning({ id: loyaltyRedemptions.id })
    .get()
  tx.update(loyaltyStamps).set({ redemptionId: id }).where(inArray(loyaltyStamps.id, used.map((s) => s.id))).run()
}

/** A returned free bottle gives the customer their purchases back. */
export function cancelRewards(tx: Tx, saleItemId: number, count: number, at: number): void {
  const rows = tx
    .select({ id: loyaltyRedemptions.id })
    .from(loyaltyRedemptions)
    .where(and(eq(loyaltyRedemptions.saleItemId, saleItemId), isNull(loyaltyRedemptions.cancelledAt)))
    .orderBy(desc(loyaltyRedemptions.id))
    .limit(count)
    .all()
  for (const { id } of rows) {
    tx.update(loyaltyStamps).set({ redemptionId: null }).where(eq(loyaltyStamps.redemptionId, id)).run()
    tx.update(loyaltyRedemptions).set({ cancelledAt: at }).where(eq(loyaltyRedemptions.id, id)).run()
  }
}

/** A returned bottle no longer counts. Unused stamps go first. */
export function cancelStamps(tx: Tx, saleItemId: number, count: number, at: number): void {
  const rules = tx.selectDistinct({ id: loyaltyStamps.ruleId }).from(loyaltyStamps).where(eq(loyaltyStamps.saleItemId, saleItemId)).all()
  for (const rule of rules) {
    const ids = tx
      .select({ id: loyaltyStamps.id })
      .from(loyaltyStamps)
      .where(and(eq(loyaltyStamps.saleItemId, saleItemId), eq(loyaltyStamps.ruleId, rule.id), isNull(loyaltyStamps.cancelledAt)))
      .orderBy(sql`${loyaltyStamps.redemptionId} is not null`, desc(loyaltyStamps.id))
      .limit(count)
      .all()
    if (ids.length > 0) tx.update(loyaltyStamps).set({ cancelledAt: at }).where(inArray(loyaltyStamps.id, ids.map((s) => s.id))).run()
  }
}

/** Progress of every customer who has some, in one read. */
export function progressByCustomer(q: Queryable, at: number): Map<number, LoyaltyProgress[]> {
  const result = new Map<number, LoyaltyProgress[]>()
  for (const rule of activeRules(q)) {
    const stamps = new Map<number, Stamp[]>()
    const rows = q
      .select({
        customerId: loyaltyStamps.customerId, id: loyaltyStamps.id, productId: loyaltyStamps.productId, earnedAt: loyaltyStamps.earnedAt
      })
      .from(loyaltyStamps)
      .where(
        and(
          eq(loyaltyStamps.ruleId, rule.id), isNull(loyaltyStamps.cancelledAt), isNull(loyaltyStamps.redemptionId),
          gte(loyaltyStamps.earnedAt, oldest(rule, at))
        )
      )
      .all()
    for (const { customerId, ...stamp } of rows) stamps.set(customerId, [...(stamps.get(customerId) ?? []), stamp])
    for (const [customerId, list] of stamps) {
      result.set(customerId, [...(result.get(customerId) ?? []), progressOf(rule, list)])
    }
  }
  return result
}

export function rewardHistory(q: Queryable, customerId: number): LoyaltyEvent[] {
  const read = (cancelled: boolean): LoyaltyEvent[] =>
    q
      .select({
        at: cancelled ? sql<number>`${loyaltyRedemptions.cancelledAt}` : loyaltyRedemptions.at,
        ruleName: loyaltyRules.name, perfume: saleItems.productName, volumeMilli: saleItems.volumeMilli,
        saleId: sales.id, saleNumber: sales.number
      })
      .from(loyaltyRedemptions)
      .innerJoin(loyaltyRules, eq(loyaltyRules.id, loyaltyRedemptions.ruleId))
      .innerJoin(saleItems, eq(saleItems.id, loyaltyRedemptions.saleItemId))
      .innerJoin(sales, eq(sales.id, saleItems.saleId))
      .where(and(eq(loyaltyRedemptions.customerId, customerId), cancelled ? isNotNull(loyaltyRedemptions.cancelledAt) : undefined))
      .all()
      .map((row) => ({ ...row, kind: cancelled ? ('reward_cancelled' as const) : ('reward' as const) }))
  return [...read(false), ...read(true)].sort((a, b) => b.at - a.at)
}

export function loyaltyService({ db, now }: ServiceContext) {
  const trace = (tx: Tx, r: LoyaltyRule) => ({
    nom: r.name, achats: r.requiredCount, differents: r.distinctPerfumes, categorie: r.categoryName ?? 'Tous les parfums',
    volume_min: r.minVolumeMilli === null ? '' : formatQuantity(r.minVolumeMilli, 'ml'), remises_comptees: r.countsDiscounted,
    validite: r.validityDays ?? 'Sans limite',
    offert: r.rewardLimit === 'any' ? "N'importe quel flacon" : [
      r.rewardMaxVolumeMilli !== null && `${formatQuantity(r.rewardMaxVolumeMilli, 'ml')} maximum`,
      r.rewardMaxPriceMillimes !== null && `${formatMoney(r.rewardMaxPriceMillimes, readSettings(tx).currency)} maximum`
    ].filter(Boolean).join(', '),
    actif: r.isActive
  })

  return {
    listRules(actor: Actor): ListedRule[] {
      requirePermission(actor, 'customers.view')
      const products = readProducts(db.orm, false).filter((p) => p.isActive && p.loyaltyEligible)
      return readRules(db.orm).map((rule) => ({
        ...rule,
        perfumesForSale: products.filter(
          (p) =>
            (rule.categoryName === null || rule.categoryName === p.category) &&
            p.prices.some((price) => rule.minVolumeMilli === null || price.volumeMilli >= rule.minVolumeMilli)
        ).length
      }))
    },

    /** Purchases already counted stay counted; new conditions apply from now on. */
    saveRule(actor: Actor, input: ParsedInputOf<'loyalty.saveRule'>): LoyaltyRule {
      requirePermission(actor, 'loyalty.manage')
      return db.write((tx) => {
        const { id: inputId, ...rest } = input
        const before = inputId === undefined ? null : readRules(tx, inputId)[0]
        if (before === undefined) throw new AppError('NOT_FOUND', "Cette règle n'existe plus.")
        if (rest.categoryId !== null && !tx.select({ id: categories.id }).from(categories).where(eq(categories.id, rest.categoryId)).get()) {
          throw new AppError('NOT_FOUND', "Cette catégorie n'existe plus.", { categoryId: 'Choisissez-en une autre' })
        }
        const limited = rest.rewardLimit === 'limited'
        const values = {
          ...rest, updatedAt: now().getTime(),
          rewardMaxVolumeMilli: limited ? rest.rewardMaxVolumeMilli : null,
          rewardMaxPriceMillimes: limited ? rest.rewardMaxPriceMillimes : null
        }
        const id = before
          ? (tx.update(loyaltyRules).set(values).where(eq(loyaltyRules.id, before.id)).run(), before.id)
          : tx.insert(loyaltyRules).values(values).returning({ id: loyaltyRules.id }).get().id
        const after = readRules(tx, id)[0]!
        recordAudit(tx, {
          at: now(), actor, action: before ? 'loyalty.rule_updated' : 'loyalty.rule_created',
          entity: { type: 'loyalty_rule', id, label: after.name },
          ...(before && { before: trace(tx, before) }), after: trace(tx, after)
        })
        return after
      })
    },

    listCategories(actor: Actor): { id: number; name: string }[] {
      requirePermission(actor, 'loyalty.manage')
      return db.orm.select({ id: categories.id, name: categories.name }).from(categories).orderBy(categories.nameKey).all()
    },

    listMembers(actor: Actor): LoyaltyMember[] {
      requirePermission(actor, 'customers.view')
      const progress = progressByCustomer(db.orm, now().getTime())
      const best = (m: LoyaltyMember): number => Math.max(...m.progress.map((p) => p.available * 1000 + p.progress / p.required))
      return db.orm
        .select({ customerId: customers.id, fullName: customers.fullName, phone: customers.phone })
        .from(customers)
        .where(eq(customers.isActive, true))
        .all()
        .flatMap((customer) => {
          const own = progress.get(customer.customerId)
          return own ? [{ ...customer, progress: own }] : []
        })
        .sort((a, b) => best(b) - best(a) || a.fullName.localeCompare(b.fullName, 'fr'))
    }
  }
}
