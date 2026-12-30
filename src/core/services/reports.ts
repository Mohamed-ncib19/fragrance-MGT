import { sql } from 'drizzle-orm'
import { businessDate } from '@shared/dates'
import { bucketUnit, daysIn, resolvePeriod, type Period } from '@shared/period'
import type { PeriodQuery } from '@shared/schemas'
import type { CustomerFigures, Dashboard, ProductFigures, Report, StockUsage } from '@shared/types'
import type { Queryable } from '../db/connection'
import { stockItems } from '../db/schema'
import { may, requirePermission, type Actor } from './actor'
import type { ServiceContext } from './context'
import { between, flows, salesFigures, trend } from './figures'
import { stockLevels, stockStatus } from './ledger'
import { readSales } from './sales'

/** Perfumes sold in the period, and those on sale that nobody bought. */
function productFigures(q: Queryable, period: Period, seesProfits: boolean): ProductFigures[] {
  return q
    .all<Omit<ProductFigures, 'isActive' | 'profitMillimes'> & { isActive: number; profit: number; uncosted: number }>(sql`
      select p.id as productId, p.name as name, p.code as code, p.image_id as imageId, p.is_active as isActive,
        coalesce(sum(f.bottles), 0) as bottles, coalesce(sum(f.amount), 0) as revenueMillimes,
        coalesce(sum(f.amount - f.vat), 0) - coalesce(sum(f.cost), 0) as profit, coalesce(sum(f.uncosted), 0) as uncosted
      from products p left join ${flows(period)} f on f.product_id = p.id
      group by p.id having p.is_active = 1 or count(f.product_id) > 0
      order by bottles desc, revenueMillimes desc, p.name_key`)
    .map(({ profit, uncosted, isActive, ...row }) => ({ ...row, isActive: !!isActive, profitMillimes: seesProfits && uncosted === 0 ? profit : null }))
}

function customerFigures(q: Queryable, period: Period): NonNullable<Report['customers']> {
  const counts = q.get<Omit<NonNullable<Report['customers']>, 'ranking'>>(sql`
    with bought as (select distinct customer_id as id from sales where customer_id is not null and ${between('business_date', period)}),
      before as (select distinct customer_id as id from sales where customer_id is not null and ${between('business_date', period.previous)})
    select (select count(*) from bought) as active,
      (select count(*) from bought b where not exists (select 1 from sales s where s.customer_id = b.id and s.business_date < ${period.from})) as added,
      (select count(*) from before) as previousActive,
      (select count(*) from before where id in (select id from bought)) as retained,
      (select count(*) from sales where customer_id is null and ${between('business_date', period)}) as anonymousSales`)
  const ranking = q.all<CustomerFigures>(sql`
    select case when c.deleted_at is null then c.id end as customerId, c.full_name as fullName, count(distinct case when f.bottles > 0 then f.sale_id end) as saleCount,
      sum(f.bottles) as bottles, sum(f.amount) as spentMillimes
    from ${flows(period)} f join customers c on c.id = f.customer_id
    -- Written in full: a bare "bottles" here would be the column, not the total.
    group by c.id having sum(f.bottles) > 0 order by spentMillimes desc, c.full_name limit 50`)
  return { ...counts, ranking }
}

function stockUsage(q: Queryable, period: Period, withSupplies: boolean): StockUsage[] {
  const used = new Map(
    q
      .all<{ itemId: number; sold: number; used: number; lost: number }>(sql`
        select item_id as itemId, -sum(case when type in ('sale', 'sale_return') then quantity_milli else 0 end) as sold,
          -sum(case when type in ('preparation_out', 'use') then quantity_milli else 0 end) as used,
          -sum(case when type = 'loss' then quantity_milli else 0 end) as lost
        from stock_movements where ${between('business_date', period)} group by item_id`)
      .map((row) => [row.itemId, row] as const)
  )
  const levels = stockLevels(q)
  const days = daysIn(period)
  const consumed = (id: number): number => {
    const row = used.get(id)
    return row ? row.sold + row.used + row.lost : 0
  }
  return q
    .select()
    .from(stockItems)
    .orderBy(stockItems.nameKey)
    .all()
    // What was deleted since still counts for the period where it was used.
    .filter((item) => withSupplies || item.kind === 'perfume')
    .filter((item) => (item.deletedAt === null ? item.isActive || used.has(item.id) : consumed(item.id) > 0))
    .map(({ id, name, kind, unit, thresholdMilli }): StockUsage => {
      const { sold = 0, used: spent = 0, lost = 0 } = used.get(id) ?? {}
      const onHandMilli = levels.get(id) ?? 0
      const total = consumed(id)
      return {
        itemId: id, name, kind, unit, soldMilli: sold, usedMilli: spent, lostMilli: lost, onHandMilli,
        status: stockStatus(onHandMilli, thresholdMilli), daysLeft: total > 0 ? Math.floor((onHandMilli * days) / total) : null
      }
    })
    .sort((a, b) => b.soldMilli + b.usedMilli + b.lostMilli - (a.soldMilli + a.usedMilli + a.lostMilli))
}

export function readReport(q: Queryable, actor: Actor, period: Period): Report {
  const unit = bucketUnit(period)
  const seesProfits = actor.permissions.has('finance.view') && actor.features.has('finance')
  return {
    period, unit, sales: salesFigures(q, period), previousSales: salesFigures(q, period.previous),
    hasVat: q.get<{ vat: number }>(sql`select coalesce(sum(abs(vat)), 0) as vat from ${flows(period)}`).vat > 0,
    trend: trend(q, period, period.previous, unit),
    bySize: q.all(sql`
      select volume_milli as volumeMilli, sum(bottles) as bottles, sum(amount) as revenueMillimes
      from ${flows(period)} group by volume_milli having sum(bottles) > 0 order by volume_milli`),
    products: productFigures(q, period, seesProfits), seesProfits,
    customers: actor.features.has('customers') ? customerFigures(q, period) : null, stock: stockUsage(q, period, actor.features.has('supplies'))
  }
}

export function reportService({ db, now }: ServiceContext) {
  const today = (): string => businessDate(now())

  return {
    report(actor: Actor, query: PeriodQuery): Report {
      requirePermission(actor, 'reports.view')
      return readReport(db.orm, actor, resolvePeriod(query, today()))
    },

    /** Each part appears only for those who have the right to that part. */
    dashboard(actor: Actor, query: PeriodQuery): Dashboard {
      requirePermission(actor, 'dashboard.view')
      const q = db.orm
      const can = actor.permissions
      const period = resolvePeriod(query, today())
      const day = resolvePeriod({ preset: 'today' }, today())
      const seesAmounts = can.has('finance.view') || can.has('reports.view')
      const amount = (value: number): number | null => (seesAmounts ? value : null)
      const [current, previous, now_, yesterday] = [period, period.previous, day, day.previous].map((range) => salesFigures(q, range)) as [
        Report['sales'], Report['sales'], Report['sales'], Report['sales']
      ]
      const unit = bucketUnit(period)
      const levels = stockLevels(q)
      const watched = can.has('stock.view')
        ? q
            .select()
            .from(stockItems)
            .orderBy(stockItems.nameKey)
            .all()
            .filter((item) => item.isActive && (item.kind === 'perfume' || actor.features.has('supplies')))
            .map(({ id, name, kind, unit: itemUnit, thresholdMilli }) => {
              const quantityMilli = levels.get(id) ?? 0
              return { id, name, kind, unit: itemUnit, quantityMilli, status: stockStatus(quantityMilli, thresholdMilli) }
            })
            .filter((item) => item.status !== 'ok')
            .sort((a, b) => Number(b.status === 'out') - Number(a.status === 'out'))
        : null
      return {
        period, unit,
        today: { saleCount: now_.saleCount, revenueMillimes: amount(now_.revenueMillimes), previousMillimes: amount(yesterday.revenueMillimes) },
        sales: {
          saleCount: current.saleCount, previousCount: previous.saleCount, revenueMillimes: amount(current.revenueMillimes),
          previousMillimes: amount(previous.revenueMillimes)
        },
        trend: seesAmounts ? trend(q, period, period.previous, unit) : null,
        top: productFigures(q, period, false).filter((p) => p.bottles > 0).slice(0, 5)
          .map(({ productId, name, imageId, bottles }) => ({ productId, name, imageId, bottles })),
        customers: may(actor, 'customers.view')
          ? q.get<{ total: number; added: number }>(sql`
              select (select count(*) from customers where is_active = 1) as total,
                (select count(*) from customers where is_active = 1
                  and date(created_at / 1000, 'unixepoch', 'localtime') between ${period.from} and ${period.to}) as added`)
          : null,
        stock: watched && { watched: watched.length, items: watched.slice(0, 5) },
        recent: can.has('sales.view') ? readSales(q, undefined, 6) : null,
        uncostedPerfumes: can.has('finance.manage') && can.has('products.manage') && actor.features.has('finance')
          ? q.get<{ n: number }>(sql`
              select count(distinct v.product_id) as n from product_variants v join products p on p.id = v.product_id join bottle_sizes z on z.id = v.size_id
              where v.is_active = 1 and p.is_active = 1 and z.is_active = 1
                and not exists (select 1 from variant_costs c where c.variant_id = v.id)`).n || null
          : null
      }
    }
  }
}
