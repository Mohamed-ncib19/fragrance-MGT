import { sql, type SQL } from 'drizzle-orm'
import { bucketKeys, type BucketUnit, type DateRange } from '@shared/period'
import type { FinanceFigures, SalesFigures, TrendPoint } from '@shared/types'
import type { Queryable } from '../db/connection'
import { COST_AT_SALE } from './costs'

/**
 * Every sales figure of the application comes from here: one row per article
 * sold, one opposite row per article returned, each on its own day. A bottle
 * that came back broken gives its price back but not its cost.
 */
export const flows = ({ from, to }: DateRange): SQL => sql`(
  select day, at, sale_id, customer_id, product_id, volume_milli, bottles, amount, vat, unit_cost * costed as cost,
    case when unit_cost is null then abs(costed) else 0 end as uncosted
  from (
    select s.business_date as day, s.at as at, s.id as sale_id, s.customer_id as customer_id, i.product_id as product_id,
      i.volume_milli as volume_milli, i.quantity as bottles, i.net_millimes as amount, i.vat_millimes as vat,
      ${sql.raw(COST_AT_SALE)} as unit_cost, i.quantity as costed
    from sales s join sale_items i on i.sale_id = s.id
    where s.business_date between ${from} and ${to}
    union all
    select r.business_date, r.at, s.id, s.customer_id, i.product_id, i.volume_milli, -l.quantity, -l.amount_millimes, -l.vat_millimes,
      ${sql.raw(COST_AT_SALE)}, case when l.restocked then -l.quantity else 0 end
    from sale_refunds r join sale_refund_lines l on l.refund_id = r.id
      join sale_items i on i.id = l.sale_item_id join sales s on s.id = i.sale_id
    where r.business_date between ${from} and ${to}
  )
)`

export const between = (column: string, { from, to }: DateRange): SQL => sql`${sql.raw(column)} between ${from} and ${to}`

/** Which hour, day or month a row belongs to. */
export const bucketOf = (unit: BucketUnit, day = 'day'): SQL =>
  sql.raw(unit === 'hour' ? "strftime('%H', at / 1000, 'unixepoch', 'localtime')" : unit === 'day' ? day : `substr(${day}, 1, 7)`)

export function salesFigures(q: Queryable, range: DateRange): SalesFigures {
  const flow = q.get<{ revenue: number; bottles: number }>(
    sql`select coalesce(sum(amount), 0) as revenue, coalesce(sum(bottles), 0) as bottles from ${flows(range)}`
  )
  const { saleCount } = q.get<{ saleCount: number }>(sql`select count(*) as saleCount from sales where ${between('business_date', range)}`)
  return { revenueMillimes: flow.revenue, bottles: flow.bottles, saleCount }
}

export function financeFigures(q: Queryable, range: DateRange): FinanceFigures {
  const flow = q.get<{ amount: number; vat: number; cost: number; uncosted: number; bottles: number }>(sql`
    select coalesce(sum(amount), 0) as amount, coalesce(sum(vat), 0) as vat, coalesce(sum(cost), 0) as cost,
      coalesce(sum(uncosted), 0) as uncosted, coalesce(sum(bottles), 0) as bottles
    from ${flows(range)}`)
  const sold = q.get<{ count: number; total: number; discounts: number; rewards: number }>(sql`
    select count(*) as count, coalesce(sum(total_millimes), 0) as total, coalesce(sum(discount_millimes), 0) as discounts,
      coalesce(sum(rewards_millimes), 0) as rewards
    from sales where ${between('business_date', range)}`)
  const { expenses } = q.get<{ expenses: number }>(
    sql`select coalesce(sum(amount_millimes), 0) as expenses from expenses where ${between('business_date', range)}`
  )
  const net = flow.amount - flow.vat
  // A profit with some costs missing would look better than it is: give none.
  const cost = flow.uncosted === 0 ? flow.cost : null
  return {
    saleCount: sold.count, bottles: flow.bottles, salesMillimes: sold.total, refundsMillimes: sold.total - flow.amount,
    revenueMillimes: flow.amount, vatMillimes: flow.vat, netRevenueMillimes: net, uncostedBottles: flow.uncosted,
    costMillimes: cost, grossProfitMillimes: cost === null ? null : net - cost, expensesMillimes: expenses,
    netProfitMillimes: cost === null ? null : net - cost - expenses, discountsMillimes: sold.discounts, rewardsMillimes: sold.rewards
  }
}

/** Hours of the day, wide enough to hold every sale and a normal opening day. */
const hoursAround = (hours: string[]): string[] => {
  const known = hours.map(Number)
  const first = Math.min(9, ...known)
  const last = Math.max(19, ...known)
  return Array.from({ length: last - first + 1 }, (_, i) => String(first + i).padStart(2, '0'))
}

/** Revenue over the period, beside the previous one at the same position. */
export function trend(q: Queryable, range: DateRange, previous: DateRange, unit: BucketUnit): TrendPoint[] {
  const read = (r: DateRange) =>
    new Map(
      q
        .all<{ key: string; revenue: number; sales: number }>(sql`
          select ${bucketOf(unit)} as key, sum(amount) as revenue, count(distinct case when bottles > 0 then sale_id end) as sales
          from ${flows(r)} group by 1`)
        .map((row) => [row.key, row] as const)
    )
  const now = read(range)
  const before = read(previous)
  const hours = unit === 'hour' ? hoursAround([...now.keys(), ...before.keys()]) : null
  const keys = hours ?? bucketKeys(range, unit as 'day' | 'month')
  const beforeKeys = hours ?? bucketKeys(previous, unit as 'day' | 'month')
  return keys.map((key, i) => {
    const old = beforeKeys[i]
    return {
      key, revenueMillimes: now.get(key)?.revenue ?? 0, saleCount: now.get(key)?.sales ?? 0,
      previousMillimes: old === undefined ? null : (before.get(old)?.revenue ?? 0)
    }
  })
}
