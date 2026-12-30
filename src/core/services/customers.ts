import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { AppError } from '@shared/result'
import type { CustomerDetail, CustomerSummary } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { customers, sales } from '../db/schema'
import { requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { activeRules, openStamps, progressByCustomer, progressOf, rewardHistory } from './loyalty'
import { readSales } from './sales'

/** Digits only, without the Tunisian prefix: one person, one key. */
export function phoneKey(phone: string): string | null {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '').replace(/^216(?=\d{8}$)/, '')
  return digits || null
}

export function customerService({ db, now }: ServiceContext) {
  const read = (q: Queryable, id?: number): CustomerSummary[] => {
    const progress = progressByCustomer(q, now().getTime())
    return q
      .select({
        customer: customers,
        saleCount: sql<number>`count(${sales.id})`,
        bottles: sql<number>`coalesce(sum((
          select sum(i.quantity - (select coalesce(sum(l.quantity), 0) from sale_refund_lines l where l.sale_item_id = i.id))
          from sale_items i where i.sale_id = sales.id and i.is_reward = 0)), 0)`,
        lastSaleDate: sql<string | null>`max(${sales.businessDate})`,
        spent: sql<number>`coalesce(sum(${sales.total}), 0) - coalesce(sum((select sum(amount_millimes) from sale_refunds r where r.sale_id = sales.id)), 0)`
      })
      .from(customers)
      .leftJoin(sales, eq(sales.customerId, customers.id))
      .where(and(isNull(customers.deletedAt), id === undefined ? undefined : eq(customers.id, id)))
      .groupBy(customers.id)
      .all()
      .map(({ customer, saleCount, bottles, lastSaleDate, spent }) => ({
        id: customer.id, fullName: customer.fullName, phone: customer.phone, email: customer.email, notes: customer.notes,
        isActive: customer.isActive, createdAt: customer.createdAt, spentMillimes: spent, saleCount, bottles, lastSaleDate,
        loyalty: progress.get(customer.id) ?? [],
        rewards: (progress.get(customer.id) ?? []).reduce((n, p) => n + p.available, 0)
      }))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.spentMillimes - a.spentMillimes || a.fullName.localeCompare(b.fullName, 'fr'))
  }

  const one = (q: Queryable, id: number): CustomerSummary => {
    const [customer] = read(q, id)
    if (!customer) throw new AppError('NOT_FOUND', 'Client introuvable.')
    return customer
  }

  const trace = (c: CustomerSummary) => ({ nom: c.fullName, phone: c.phone, email: c.email, notes: c.notes })

  return {
    list(actor: Actor): CustomerSummary[] {
      requirePermission(actor, 'customers.view')
      return read(db.orm)
    },

    get(actor: Actor, id: number): CustomerDetail {
      requirePermission(actor, 'customers.view')
      const q = db.orm
      const at = now().getTime()
      return {
        ...one(q, id),
        favorites: q.all<{ productId: number; name: string; bottles: number }>(sql`
          select i.product_id as productId, p.name as name,
            sum(i.quantity - (select coalesce(sum(l.quantity), 0) from sale_refund_lines l where l.sale_item_id = i.id)) as bottles
          from sale_items i join sales s on s.id = i.sale_id join products p on p.id = i.product_id
          where s.customer_id = ${id} group by i.product_id having bottles > 0 order by bottles desc, p.name limit 5`),
        loyalty: activeRules(q).map((rule) => progressOf(rule, openStamps(q, rule, id, at))),
        rewardHistory: actor.features.has('loyalty') ? rewardHistory(q, id) : [],
        sales: readSales(q, eq(sales.customerId, id), 100)
      }
    },

    save(actor: Actor, input: ParsedInputOf<'customers.save'>): CustomerSummary {
      requirePermission(actor, 'customers.manage')
      return db.write((tx: Tx) => {
        const { id: inputId, ...rest } = input
        const before = inputId === undefined ? null : one(tx, inputId)
        const key = phoneKey(rest.phone)
        const twin = key && tx.select().from(customers).where(and(eq(customers.phoneKey, key), ne(customers.id, before?.id ?? 0), isNull(customers.deletedAt))).get()
        if (twin) throw new AppError('CONFLICT', `Ce numéro est déjà celui de ${twin.fullName}.`, { phone: `Déjà utilisé par ${twin.fullName}` })
        const at = now().getTime()
        const values = { ...rest, phoneKey: key, updatedAt: at }
        const id = before
          ? (tx.update(customers).set(values).where(eq(customers.id, before.id)).run(), before.id)
          : tx.insert(customers).values({ ...values, isActive: true, createdAt: at }).returning({ id: customers.id }).get().id
        const after = one(tx, id)
        recordAudit(tx, {
          at: now(), actor, action: before ? 'customer.updated' : 'customer.created',
          entity: { type: 'customer', id, label: after.fullName }, ...(before && { before: trace(before) }), after: trace(after)
        })
        return after
      })
    },

    setActive(actor: Actor, input: ParsedInputOf<'customers.setActive'>): CustomerSummary {
      requirePermission(actor, 'customers.manage')
      return db.write((tx) => {
        const customer = one(tx, input.id)
        if (customer.isActive === input.isActive) return customer
        tx.update(customers).set({ isActive: input.isActive, updatedAt: now().getTime() }).where(eq(customers.id, input.id)).run()
        recordAudit(tx, {
          at: now(), actor, action: input.isActive ? 'customer.activated' : 'customer.deactivated',
          entity: { type: 'customer', id: customer.id, label: customer.fullName }
        })
        return one(tx, input.id)
      })
    },

    /** Gone from every list, with their loyalty. Their purchases stay in the accounts. */
    remove(actor: Actor, id: number): void {
      requirePermission(actor, 'customers.delete')
      db.write((tx) => {
        const customer = one(tx, id)
        const at = now().getTime()
        tx.update(customers).set({ isActive: false, updatedAt: at, deletedAt: at }).where(eq(customers.id, id)).run()
        recordAudit(tx, {
          at: now(), actor, action: 'customer.removed', entity: { type: 'customer', id, label: customer.fullName },
          before: { ...trace(customer), ...(customer.rewards > 0 && { offerts_perdus: customer.rewards }) }
        })
      })
    }
  }
}
