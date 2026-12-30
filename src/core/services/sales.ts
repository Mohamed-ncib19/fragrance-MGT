import { and, desc, eq, gte, inArray, isNull, lt, lte, sql, type SQL } from 'drizzle-orm'
import { businessDate, localDayRange } from '@shared/dates'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { countRewards } from '@shared/loyalty'
import { formatMoney } from '@shared/money'
import { allocate, includedVat, priceSale, refundAmount, smallestAmount, withinDiscountLimit, type Pricing } from '@shared/pricing'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import type { Cart, Settings } from '@shared/schemas'
import type { Catalog, LoyaltyRule, Quote, SaleDetail, SalePage, SaleStatus, SaleSummary, SoldBottle } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import {
  bottleSizes, customers, loyaltyStamps, payments, products, productVariants, receiptCounters, saleItems, saleRefundLines,
  saleRefunds, sales, stockItems, users
} from '../db/schema'
import { requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import { openSession } from './cash'
import { readProducts } from './catalog'
import type { ServiceContext } from './context'
import { move, onHand, shortage } from './ledger'
import {
  activeRules, cancelRewards, cancelStamps, earnsStamp, openStamps, progressOf, redeem, rewardRefusal, type Purchase
} from './loyalty'
import { readSettings } from './settings'

const MAX_BOTTLES = 1000

interface Line {
  variantId: number
  quantity: number
  discount: Cart['lines'][number]['discount']
  rewardRuleId: number | null
  productId: number
  productName: string
  categoryId: number | null
  loyaltyEligible: boolean
  perfumeItemId: number
  bottleItemId: number | null
  volumeMilli: number
  unitPrice: number
  onSale: boolean
}

/** Everything worked out about a cart. The screen and the sale use the same one. */
interface Evaluation {
  lines: Line[]
  pricing: Pricing
  quote: Quote
}

// Outer columns are written in full inside subqueries: without a join, Drizzle
// writes a bare "id", which SQLite reads as the id of the inner table.
const SUMMARY = {
  id: sales.id, number: sales.number, at: sales.at, businessDate: sales.businessDate,
  customerId: sql<number | null>`case when ${customers.deletedAt} is null then ${sales.customerId} end`,
  customerName: customers.fullName, userName: users.fullName, totalMillimes: sales.total,
  subtotal: sales.subtotal, discount: sales.discount, rewards: sales.rewards, vatPercent: sales.vatPercent, vat: sales.vat,
  bottles: sql<number>`(select sum(quantity) from sale_items where sale_id = sales.id)`,
  returned: sql<number>`(select coalesce(sum(l.quantity), 0) from sale_refund_lines l join sale_refunds r on r.id = l.refund_id where r.sale_id = sales.id)`,
  refundedMillimes: sql<number>`(select coalesce(sum(amount_millimes), 0) from sale_refunds where sale_id = sales.id)`
}

const statusOf = (bottles: number, returned: number): SaleStatus =>
  returned === 0 ? 'completed' : returned >= bottles ? 'refunded' : 'partially_refunded'

export function readSales(q: Queryable, where: SQL | undefined, limit: number): SaleSummary[] {
  const rows = q
    .select(SUMMARY)
    .from(sales)
    .innerJoin(users, eq(users.id, sales.userId))
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .where(where)
    .orderBy(desc(sales.id))
    .limit(limit)
    .all()
  const sold = new Map<number, SoldBottle[]>(rows.map((sale) => [sale.id, []]))
  const items = q
    .select({
      saleId: saleItems.saleId, productName: saleItems.productName, imageId: products.imageId, volumeMilli: saleItems.volumeMilli,
      quantity: saleItems.quantity, isReward: saleItems.isReward
    })
    .from(saleItems)
    .innerJoin(products, eq(products.id, saleItems.productId))
    .where(inArray(saleItems.saleId, [...sold.keys()]))
    .orderBy(saleItems.id)
    .all()
  for (const { saleId, ...bottle } of items) sold.get(saleId)!.push(bottle)
  return rows.map(({ returned, subtotal: _s, rewards: _r, vatPercent: _p, vat: _v, ...sale }) => ({
    ...sale, status: statusOf(sale.bottles, returned), perfumes: sold.get(sale.id)!
  }))
}

export function salesService({ db, now }: ServiceContext) {
  const resolve = (q: Queryable, cart: Cart): Line[] =>
    cart.lines.map((line) => {
      const row = q
        .select({ variant: productVariants, size: bottleSizes, product: products, item: stockItems })
        .from(productVariants)
        .innerJoin(bottleSizes, eq(bottleSizes.id, productVariants.sizeId))
        .innerJoin(products, eq(products.id, productVariants.productId))
        .innerJoin(stockItems, eq(stockItems.productId, products.id))
        .where(eq(productVariants.id, line.variantId))
        .get()
      if (!row) throw new AppError('NOT_FOUND', "Un parfum du panier n'existe plus.")
      const { variant, size, product, item } = row
      return {
        ...line, productId: product.id, productName: product.name, categoryId: product.categoryId,
        loyaltyEligible: product.loyaltyEligible, perfumeItemId: item.id,
        bottleItemId: size.deductBottle ? size.bottleItemId : null, volumeMilli: size.volumeMilli,
        unitPrice: variant.priceMillimes, onSale: variant.isActive && size.isActive && product.isActive
      }
    })

  const price = (lines: Line[], cart: Cart, settings: Settings): Pricing =>
    priceSale(lines.map((l) => ({ ...l, isReward: l.rewardRuleId !== null })), cart.discount, settings.currency)

  const purchaseOf = (line: Line, discount: number): Purchase => ({ ...line, discounted: discount > 0 })

  /** Rewards reachable with these lines: past purchases plus those being paid now. */
  const count = (rules: LoyaltyRule[], rule: LoyaltyRule, past: ReturnType<typeof openStamps>, lines: Line[], pricing: Pricing, at: number) => {
    const stamps = [...past]
    lines.forEach((line, i) => {
      if (line.rewardRuleId !== null || !earnsStamp(rules, rule, purchaseOf(line, pricing.lines[i]!.discount))) return
      for (let n = 0; n < line.quantity; n++) stamps.push({ id: -stamps.length - 1, productId: line.productId, earnedAt: at })
    })
    return stamps
  }

  const claimed = (rule: LoyaltyRule, lines: Line[]): number =>
    lines.reduce((n, l) => n + (l.rewardRuleId === rule.id ? l.quantity : 0), 0)

  const evaluate = (q: Queryable, actor: Actor, cart: Cart): Evaluation => {
    const settings = readSettings(q)
    const at = now().getTime()
    const lines = resolve(q, cart)
    const bottles = lines.reduce((n, l) => n + l.quantity, 0)
    if (bottles > MAX_BOTTLES) throw new AppError('VALIDATION', `${MAX_BOTTLES} flacons maximum par vente.`)
    const pricing = price(lines, cart, settings)
    const problems: string[] = []
    const problem = (text: string | null): void => {
      if (text && !problems.includes(text)) problems.push(text)
    }

    for (const line of lines) {
      if (!line.onSale) problem(`${line.productName} en ${formatQuantity(line.volumeMilli, 'ml')} n'est plus en vente.`)
    }

    // Stock, all lines together: two sizes of one perfume share the same tank.
    const needs = new Map<number, number>()
    const need = (itemId: number, quantity: number): void => void needs.set(itemId, (needs.get(itemId) ?? 0) + quantity)
    for (const line of lines) {
      need(line.perfumeItemId, line.volumeMilli * line.quantity)
      if (line.bottleItemId !== null) need(line.bottleItemId, 1000 * line.quantity)
    }
    for (const [itemId, quantity] of needs) {
      const have = onHand(q, itemId)
      if (have < quantity) problem(shortage(q.select().from(stockItems).where(eq(stockItems.id, itemId)).get()!, have, quantity))
    }

    // Discounts, as the administrator allows them.
    if (settings.discountScope === 'sale' && lines.some((l) => l.discount && l.rewardRuleId === null)) {
      problem('Les remises se font uniquement sur le total.')
    }
    if (settings.discountScope === 'line' && cart.discount) problem('Les remises se font uniquement par article.')
    if (!actor.permissions.has('sales.discount')) {
      const priced = lines.map((l) => ({ ...l, isReward: l.rewardRuleId !== null }))
      if (!withinDiscountLimit(priced, pricing, settings.discountMaxPercent, settings.currency)) {
        problem(
          settings.discountMaxPercent === 0
            ? "Vous n'êtes pas autorisé à faire une remise."
            : `Remise trop élevée : ${settings.discountMaxPercent} % maximum.`
        )
      }
    }

    // Loyalty.
    const customer = cart.customerId === null ? null : q.select().from(customers).where(eq(customers.id, cart.customerId)).get()
    if (cart.customerId !== null) {
      if (!actor.features.has('customers')) problem('Les clients sont désactivés dans les réglages. Retirez le client de cette vente.')
      else if (!customer?.isActive) problem("Ce client n'est plus actif.")
    }
    const rules = activeRules(q)
    const hints = new Map<number, number>()
    const loyalty = customer
      ? rules.map((rule) => {
          const past = openStamps(q, rule, customer.id, at)
          const countRule = { required: rule.requiredCount, distinct: rule.distinctPerfumes }
          const progress = progressOf(rule, count(rules, rule, past, lines, pricing, at))
          const taken = claimed(rule, lines)
          if (taken > progress.available) problem(`Pas encore assez d'achats pour « ${rule.name} ».`)
          else {
            // A bottle turned into a reward stops counting: check what remains.
            lines.forEach((line, i) => {
              if (line.rewardRuleId !== null || hints.has(i) || rewardRefusal(rule, line, q)) return
              const without = [...lines, { ...line, quantity: 1, rewardRuleId: rule.id }]
              without[i] = { ...line, quantity: line.quantity - 1 }
              const stamps = count(rules, rule, past, without, price(without, cart, settings), at)
              if (countRewards(stamps, countRule).available > taken) hints.set(i, rule.id)
            })
          }
          return { ...progress, available: progress.available - taken }
        })
      : []
    for (const line of lines) {
      if (line.rewardRuleId === null) continue
      const rule = rules.find((r) => r.id === line.rewardRuleId)
      if (!customer) problem('Associez un client pour offrir un parfum.')
      else problem(rule ? rewardRefusal(rule, line, q) : "Cette offre de fidélité n'est plus active.")
    }

    return {
      lines, pricing,
      quote: {
        ...pricing, problems, loyalty,
        lines: lines.map((line, i) => ({
          ...pricing.lines[i]!, variantId: line.variantId, productName: line.productName, volumeMilli: line.volumeMilli,
          unitPrice: line.unitPrice, rewardRuleId: hints.get(i) ?? null
        }))
      }
    }
  }

  const refundBlocked = (sale: Pick<SaleSummary, 'at' | 'status'>, settings: Settings): string | null => {
    if (sale.status === 'refunded') return 'Cette vente est entièrement remboursée.'
    if (settings.refundMaxDays === null) return null
    const [soldOn] = localDayRange(businessDate(new Date(sale.at)))
    const [today] = localDayRange(businessDate(now()))
    return Math.round((today - soldOn) / 86_400_000) > settings.refundMaxDays
      ? `Le délai de remboursement de ${settings.refundMaxDays} jour(s) est dépassé.`
      : null
  }

  const readSale = (q: Queryable, id: number): SaleDetail => {
    const row = q
      .select(SUMMARY)
      .from(sales)
      .innerJoin(users, eq(users.id, sales.userId))
      .leftJoin(customers, eq(customers.id, sales.customerId))
      .where(eq(sales.id, id))
      .get()
    if (!row) throw new AppError('NOT_FOUND', 'Vente introuvable.')
    const { returned, ...sale } = row
    const status = statusOf(sale.bottles, returned)
    const items = q
      .select({
        id: saleItems.id, productId: saleItems.productId, productName: saleItems.productName, imageId: products.imageId, volumeMilli: saleItems.volumeMilli,
        unitPrice: saleItems.unitPrice, quantity: saleItems.quantity, gross: saleItems.gross, discount: saleItems.discount,
        net: saleItems.net, isReward: saleItems.isReward,
        returned: sql<number>`(select coalesce(sum(l.quantity), 0) from sale_refund_lines l where l.sale_item_id = sale_items.id)`,
        canRestock: sql`${products.deletedAt} is null`.mapWith(Boolean)
      })
      .from(saleItems)
      .innerJoin(products, eq(products.id, saleItems.productId))
      .where(eq(saleItems.saleId, id))
      .orderBy(saleItems.id)
      .all()
      .map((item) => {
        const used = q
          .select({ n: sql<number>`count(*)` })
          .from(loyaltyStamps)
          .where(and(eq(loyaltyStamps.saleItemId, item.id), sql`${loyaltyStamps.redemptionId} is not null and ${loyaltyStamps.cancelledAt} is null`))
          .groupBy(loyaltyStamps.ruleId)
          .all()
        return { ...item, usedForReward: Math.max(0, ...used.map((u) => u.n)) }
      })
    const received = q
      .select({ received: payments.received })
      .from(payments)
      .where(and(eq(payments.saleId, id), eq(payments.direction, 'in')))
      .get()
    return {
      ...sale, status, items, receivedMillimes: received?.received ?? 0,
      refunds: q
        .select({
          id: saleRefunds.id, at: saleRefunds.at, userName: users.fullName, reason: saleRefunds.reason, amountMillimes: saleRefunds.amount
        })
        .from(saleRefunds)
        .innerJoin(users, eq(users.id, saleRefunds.userId))
        .where(eq(saleRefunds.saleId, id))
        .orderBy(saleRefunds.id)
        .all(),
      refundBlocked: refundBlocked({ at: sale.at, status }, readSettings(q))
    }
  }

  const nextNumber = (tx: Tx, year: number): string => {
    const { last } = tx
      .insert(receiptCounters)
      .values({ year, last: 1 })
      .onConflictDoUpdate({ target: receiptCounters.year, set: { last: sql`${receiptCounters.last} + 1` } })
      .returning({ last: receiptCounters.last })
      .get()
    return `${year}-${String(last).padStart(6, '0')}`
  }

  return {
    catalog(actor: Actor): Catalog {
      requirePermission(actor, 'sales.create')
      const settings = readSettings(db.orm)
      return {
        products: readProducts(db.orm, false)
          .filter((p) => p.isActive && p.prices.length > 0)
          .map(({ id, code, name, brand, category, imageId, stockMilli, prices }) => ({
            id, code, name, brand, category, imageId, stockMilli, prices
          })),
        discounts: {
          maxPercent: actor.permissions.has('sales.discount') ? 100 : settings.discountMaxPercent, scope: settings.discountScope
        }
      }
    },

    quote(actor: Actor, cart: Cart): Quote {
      requirePermission(actor, 'sales.create')
      return evaluate(db.orm, actor, cart).quote
    },

    /** Sale, stock, payment and loyalty: all recorded together, or nothing. */
    create(actor: Actor, input: ParsedInputOf<'sales.create'>): SaleDetail {
      requirePermission(actor, 'sales.create')
      return db.write((tx) => {
        const twin = tx.select({ id: sales.id }).from(sales).where(eq(sales.clientRef, input.clientRef)).get()
        if (twin) return readSale(tx, twin.id)

        const { lines, pricing, quote } = evaluate(tx, actor, input)
        if (quote.problems.length > 0) throw new AppError('CONFLICT', quote.problems.join(' '))
        const { currency, vatPercent } = readSettings(tx)
        if (pricing.total !== input.expectedTotal) {
          throw new AppError('CONFLICT', `Un prix a changé : le total est maintenant de ${formatMoney(pricing.total, currency)}. Vérifiez le panier.`)
        }
        const received = input.receivedMillimes ?? pricing.total
        if (received < pricing.total) {
          throw new AppError('VALIDATION', 'Le montant reçu est inférieur au total.', { receivedMillimes: 'Montant insuffisant' })
        }

        const at = now().getTime()
        const when = { at, businessDate: businessDate(now()), userId: actor.id }
        const number = nextNumber(tx, now().getFullYear())
        const vat = includedVat(pricing.total, vatPercent, currency)
        const vatShares = allocate(vat, pricing.lines.map((l) => l.net), smallestAmount(currency))
        const { id: saleId } = tx
          .insert(sales)
          .values({
            clientRef: input.clientRef, number, customerId: input.customerId, ...when,
            subtotal: pricing.subtotal, discount: pricing.discount, rewards: pricing.rewards, total: pricing.total,
            vatPercent, vat
          })
          .returning({ id: sales.id })
          .get()

        const rules = input.customerId === null ? [] : activeRules(tx)
        const gifts: { rule: LoyaltyRule; saleItemId: number }[] = []
        lines.forEach((line, i) => {
          const amounts = pricing.lines[i]!
          const { id: saleItemId } = tx
            .insert(saleItems)
            .values({
              saleId, variantId: line.variantId, productId: line.productId, productName: line.productName,
              volumeMilli: line.volumeMilli, unitPrice: line.unitPrice, quantity: line.quantity,
              isReward: line.rewardRuleId !== null, bottleItemId: line.bottleItemId, ...amounts, vat: vatShares[i]!
            })
            .returning({ id: saleItems.id })
            .get()
          const out = { type: 'sale' as const, reason: `Vente ${number}`, saleId, ...when }
          move(tx, { ...out, itemId: line.perfumeItemId, quantityMilli: -line.volumeMilli * line.quantity })
          if (line.bottleItemId !== null) move(tx, { ...out, itemId: line.bottleItemId, quantityMilli: -1000 * line.quantity })

          if (input.customerId === null) return
          for (const rule of rules) {
            if (line.rewardRuleId === rule.id) {
              for (let n = 0; n < line.quantity; n++) gifts.push({ rule, saleItemId })
            } else if (line.rewardRuleId === null && earnsStamp(rules, rule, purchaseOf(line, amounts.discount))) {
              for (let n = 0; n < line.quantity; n++) {
                tx.insert(loyaltyStamps)
                  .values({ ruleId: rule.id, customerId: input.customerId, saleItemId, productId: line.productId, earnedAt: at })
                  .run()
              }
            }
          }
        })
        for (const { rule, saleItemId } of gifts) redeem(tx, rule, input.customerId!, saleItemId, at)

        if (pricing.total > 0) {
          const sessionId = openSession(tx)?.id ?? null
          tx.insert(payments).values({ saleId, method: 'cash', direction: 'in', amount: pricing.total, received, sessionId, ...when }).run()
        }
        recordAudit(tx, {
          at: now(), actor, action: 'sale.completed', entity: { type: 'sale', id: saleId, label: number },
          after: {
            total: formatMoney(pricing.total, currency),
            ...(pricing.discount > 0 && { remise: formatMoney(pricing.discount, currency) }),
            ...(gifts.length > 0 && { offerts: gifts.length })
          }
        })
        return readSale(tx, saleId)
      })
    },

    list(actor: Actor, query: ParsedInputOf<'sales.list'>): SalePage {
      requirePermission(actor, 'sales.view')
      const filters: SQL[] = []
      if (query.search) {
        const like = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`
        filters.push(sql`(${sales.number} like ${like} escape '\\' or ${customers.fullName} like ${like} escape '\\')`)
      }
      if (query.customerId) filters.push(eq(sales.customerId, query.customerId))
      if (query.from) filters.push(gte(sales.businessDate, query.from))
      if (query.to) filters.push(lte(sales.businessDate, query.to))
      const rows = readSales(db.orm, and(...filters, query.beforeId ? lt(sales.id, query.beforeId) : undefined), query.limit + 1)
      const entries = rows.slice(0, query.limit)
      const days = db.orm
        .select({ day: sales.businessDate, count: sql<number>`count(*)` })
        .from(sales)
        .leftJoin(customers, eq(customers.id, sales.customerId))
        .where(and(...filters, inArray(sales.businessDate, [...new Set(entries.map((sale) => sale.businessDate))])))
        .groupBy(sales.businessDate)
        .all()
      return { entries, days: Object.fromEntries(days.map(({ day, count }) => [day, count])), nextBeforeId: rows.length > query.limit ? (entries.at(-1)?.id ?? null) : null }
    },

    get(actor: Actor, id: number): SaleDetail {
      requirePermission(actor, 'sales.view')
      return readSale(db.orm, id)
    },

    /** Cancelling a sale is refunding all of it. The original is never edited. */
    refund(actor: Actor, input: ParsedInputOf<'sales.refund'>): SaleDetail {
      requirePermission(actor, 'sales.cancel')
      return db.write((tx) => {
        if (tx.select({ id: saleRefunds.id }).from(saleRefunds).where(eq(saleRefunds.clientRef, input.clientRef)).get()) {
          return readSale(tx, input.saleId)
        }
        const sale = readSale(tx, input.saleId)
        if (sale.refundBlocked) throw new AppError('INVALID_STATE', sale.refundBlocked)
        if (new Set(input.lines.map((l) => l.saleItemId)).size !== input.lines.length) {
          throw new AppError('VALIDATION', 'Un article est présent deux fois.')
        }
        const stored = new Map(
          tx.select().from(saleItems).where(inArray(saleItems.id, input.lines.map((l) => l.saleItemId))).all().map((i) => [i.id, i])
        )
        const lines = input.lines.map((line) => {
          const item = sale.items.find((i) => i.id === line.saleItemId)
          if (!item) throw new AppError('NOT_FOUND', "Cet article n'appartient pas à cette vente.")
          const left = item.quantity - item.returned
          if (line.quantity > left) {
            throw new AppError('CONFLICT', `${item.productName} : ${left} flacon(s) au plus peuvent être retournés.`)
          }
          if (line.restock && !item.canRestock) {
            throw new AppError('INVALID_STATE', `${item.productName} a été supprimé : ce qui revient ne peut plus être remis en stock.`)
          }
          const { bottleItemId, vat } = stored.get(item.id)!
          return {
            ...line, item, bottleItemId, amount: refundAmount(item, item.returned, line.quantity),
            vat: refundAmount({ net: vat, quantity: item.quantity }, item.returned, line.quantity)
          }
        })
        const amount = lines.reduce((sum, l) => sum + l.amount, 0)
        const at = now().getTime()
        const when = { at, businessDate: businessDate(now()), userId: actor.id }
        const { id: refundId } = tx
          .insert(saleRefunds)
          .values({ clientRef: input.clientRef, saleId: sale.id, reason: input.reason, amount, vat: lines.reduce((sum, l) => sum + l.vat, 0), ...when })
          .returning({ id: saleRefunds.id })
          .get()

        // Free bottles first: their purchases become available again before
        // those purchases are themselves cancelled.
        for (const line of [...lines].sort((a, b) => Number(b.item.isReward) - Number(a.item.isReward))) {
          tx.insert(saleRefundLines)
            .values({ refundId, saleItemId: line.item.id, quantity: line.quantity, amount: line.amount, vat: line.vat, restocked: line.restock })
            .run()
          if (line.restock) {
            const back = { type: 'sale_return' as const, reason: `Retour ${sale.number} : ${input.reason}`, refundId, ...when }
            const perfume = tx.select({ id: stockItems.id }).from(stockItems).where(eq(stockItems.productId, line.item.productId)).get()!
            move(tx, { ...back, itemId: perfume.id, quantityMilli: line.item.volumeMilli * line.quantity })
            // An empty bottle no longer counted has nowhere to go back to.
            const bottle = line.bottleItemId === null
              ? undefined
              : tx.select({ id: stockItems.id }).from(stockItems).where(and(eq(stockItems.id, line.bottleItemId), isNull(stockItems.deletedAt))).get()
            if (bottle) move(tx, { ...back, itemId: bottle.id, quantityMilli: 1000 * line.quantity })
          }
          if (line.item.isReward) cancelRewards(tx, line.item.id, line.quantity, at)
          else cancelStamps(tx, line.item.id, line.quantity, at)
        }
        if (amount > 0) {
          const sessionId = openSession(tx)?.id ?? null
          tx.insert(payments)
            .values({ saleId: sale.id, refundId, method: 'cash', direction: 'out', amount, received: amount, sessionId, ...when })
            .run()
        }
        const { currency } = readSettings(tx)
        recordAudit(tx, {
          at: now(), actor, action: 'sale.refunded', entity: { type: 'sale', id: sale.id, label: sale.number },
          after: {
            montant: formatMoney(amount, currency), raison: input.reason,
            articles: lines
              .map((l) => `${l.quantity} × ${l.item.productName} ${formatQuantity(l.item.volumeMilli, 'ml')} (${l.restock ? 'remis en stock' : 'perte'})`)
              .join(', ')
          }
        })
        return readSale(tx, sale.id)
      })
    }
  }
}
