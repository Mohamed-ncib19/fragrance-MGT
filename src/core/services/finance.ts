import { and, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm'
import { businessDate } from '@shared/dates'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { formatMoney } from '@shared/money'
import { bucketKeys, bucketUnit, resolvePeriod, type DateRange } from '@shared/period'
import { AppError } from '@shared/result'
import type { PeriodQuery } from '@shared/schemas'
import { nameKey } from '@shared/text'
import type { Expense, ExpenseList, FinanceBucket, FinanceSummary, JournalEntry, JournalPage } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { cashMovements, expenseCategories, expenses, users } from '../db/schema'
import { requireFeature, requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import { moveCash, openSession } from './cash'
import type { ServiceContext } from './context'
import { between, bucketOf, financeFigures, flows } from './figures'
import { readSettings } from './settings'

export function readExpenses(q: Queryable, range: DateRange): Expense[] {
  return q
    .select({
      id: expenses.id, businessDate: expenses.businessDate, category: expenseCategories.name, description: expenses.description,
      amountMillimes: expenses.amount, userName: users.fullName,
      fromDrawer: sql<number>`exists (select 1 from cash_movements m where m.expense_id = expenses.id)`,
      isCancelled: sql<number>`exists (select 1 from expenses c where c.cancels_id = expenses.id)`
    })
    .from(expenses)
    .innerJoin(expenseCategories, eq(expenseCategories.id, expenses.categoryId))
    .innerJoin(users, eq(users.id, expenses.userId))
    .where(and(gte(expenses.businessDate, range.from), lte(expenses.businessDate, range.to), sql`expenses.cancels_id is null`))
    .orderBy(desc(expenses.businessDate), desc(expenses.id))
    .all()
    .map((row) => ({ ...row, fromDrawer: !!row.fromDrawer, isCancelled: !!row.isCancelled }))
}

export function readFinance(q: Queryable, period: FinanceSummary['period']): FinanceSummary {
  const unit = bucketUnit(period) === 'month' ? 'month' : 'day'
  const sold = new Map(
    q
      .all<{ key: string; net: number; cost: number; uncosted: number; sales: number }>(sql`
        select ${bucketOf(unit)} as key, sum(amount - vat) as net, coalesce(sum(cost), 0) as cost, sum(uncosted) as uncosted,
          count(distinct case when bottles > 0 then sale_id end) as sales
        from ${flows(period)} group by 1`)
      .map((row) => [row.key, row] as const)
  )
  const spent = new Map(
    q
      .all<{ key: string; amount: number }>(sql`
        select ${bucketOf(unit, 'business_date')} as key, sum(amount_millimes) as amount
        from expenses where ${between('business_date', period)} group by 1`)
      .map((row) => [row.key, row.amount] as const)
  )
  const buckets = bucketKeys(period, unit).map((key): FinanceBucket => {
    const sales = sold.get(key)
    const net = sales?.net ?? 0
    const cost = sales?.uncosted ? null : (sales?.cost ?? 0)
    const amount = spent.get(key) ?? 0
    return {
      key, saleCount: sales?.sales ?? 0, netRevenueMillimes: net, costMillimes: cost, expensesMillimes: amount,
      netProfitMillimes: cost === null ? null : net - cost - amount
    }
  })
  const purchases = q.get<{ totalMillimes: number; unpriced: number }>(sql`
    select coalesce(sum(cost_millimes), 0) as totalMillimes, count(*) - count(cost_millimes) as unpriced
    from stock_movements where type = 'purchase' and ${between('business_date', period)}`)
  const cash = q.get<FinanceSummary['cash']>(sql`
    select
      (select coalesce(sum(amount_millimes), 0) from payments where direction = 'in' and ${between('business_date', period)}) as sales,
      (select coalesce(sum(amount_millimes), 0) from payments where direction = 'out' and ${between('business_date', period)}) as refunds,
      (select coalesce(sum(amount_millimes), 0) from cash_movements where expense_id is null and amount_millimes > 0 and ${between('business_date', period)}) as entries,
      (select coalesce(-sum(amount_millimes), 0) from cash_movements where expense_id is null and amount_millimes < 0 and ${between('business_date', period)}) as withdrawals,
      (select coalesce(-sum(amount_millimes), 0) from cash_movements where expense_id is not null and ${between('business_date', period)}) as expenses,
      (select coalesce(sum(counted_millimes - expected_millimes), 0) from cash_sessions where is_open = 0 and ${between('business_date', period)}) as differencesMillimes`)
  return {
    period, unit, current: financeFigures(q, period), previous: financeFigures(q, period.previous), buckets,
    expensesByCategory: q.all(sql`
      select c.name as category, sum(e.amount_millimes) as amountMillimes
      from expenses e join expense_categories c on c.id = e.category_id
      where ${between('e.business_date', period)} group by c.id having amountMillimes > 0 order by amountMillimes desc, c.name`),
    purchases, cash
  }
}

/** Every operation behind the figures, newest first. */
const JOURNAL = `
  select 'sale' as kind, at, business_date as day, number as label, total_millimes as amount, id as sale_id from sales
  union all
  select 'refund', r.at, r.business_date, s.number || ', ' || r.reason, -r.amount_millimes, s.id from sale_refunds r join sales s on s.id = r.sale_id
  union all
  select 'expense', e.at, e.business_date, c.name || case when e.description = '' then '' else ', ' || e.description end
    || case when e.cancels_id is null then '' else ' (annulation)' end, -e.amount_millimes, null
  from expenses e join expense_categories c on c.id = e.category_id
  union all
  select 'purchase', p.at, p.business_date, coalesce(f.name, 'Achat de stock') || case when p.reference = '' then '' else ', ' || p.reference end,
    -sum(m.cost_millimes), null
  from purchases p join stock_movements m on m.purchase_id = p.id left join suppliers f on f.id = p.supplier_id
  where m.type = 'purchase' and m.cost_millimes > 0 group by p.id
  union all
  select 'cash', at, business_date, reason, amount_millimes, null from cash_movements where expense_id is null
  union all
  select 'difference', closed_at, business_date, 'Comptage de la caisse', counted_millimes - expected_millimes, null
  from cash_sessions where is_open = 0 and counted_millimes <> expected_millimes`

export function financeService({ db, now }: ServiceContext) {
  const periodOf = (query: PeriodQuery) => resolvePeriod(query, businessDate(now()))

  const categoryId = (tx: Tx, name: string): number => {
    const key = nameKey(name)
    const known = tx.select({ id: expenseCategories.id }).from(expenseCategories).where(eq(expenseCategories.nameKey, key)).get()
    return (known ?? tx.insert(expenseCategories).values({ name, nameKey: key }).returning({ id: expenseCategories.id }).get()).id
  }

  return {
    summary(actor: Actor, query: PeriodQuery): FinanceSummary {
      requirePermission(actor, 'finance.view')
      requireFeature(actor, 'finance')
      return readFinance(db.orm, periodOf(query))
    },

    journal(actor: Actor, query: ParsedInputOf<'finance.journal'>): JournalPage {
      requirePermission(actor, 'finance.view')
      requireFeature(actor, 'finance')
      const kind: SQL = query.kind ? sql`and kind = ${query.kind}` : sql``
      const rows = db.orm.all<JournalEntry>(sql`
        select kind, at, day as businessDate, label, amount as amountMillimes, sale_id as saleId from (${sql.raw(JOURNAL)})
        where ${between('day', periodOf(query))} ${kind} order by day desc, at desc limit ${query.limit + 1} offset ${query.offset}`)
      return { entries: rows.slice(0, query.limit), hasMore: rows.length > query.limit }
    },

    listExpenses(actor: Actor, query: PeriodQuery): ExpenseList {
      requirePermission(actor, 'finance.view')
      requireFeature(actor, 'finance')
      const period = periodOf(query)
      const entries = readExpenses(db.orm, period)
      return {
        period, entries, totalMillimes: entries.reduce((sum, e) => sum + (e.isCancelled ? 0 : e.amountMillimes), 0),
        categories: db.orm.select({ name: expenseCategories.name }).from(expenseCategories).orderBy(expenseCategories.nameKey).all().map((c) => c.name)
      }
    },

    addExpense(actor: Actor, input: ParsedInputOf<'expenses.create'>): void {
      requirePermission(actor, 'finance.manage')
      requireFeature(actor, 'finance')
      db.write((tx) => {
        if (tx.select({ id: expenses.id }).from(expenses).where(eq(expenses.clientRef, input.clientRef)).get()) return
        const today = businessDate(now())
        if (input.date > today) throw new AppError('VALIDATION', 'La date est dans le futur.', { date: 'Date future' })
        const when = { at: now().getTime(), userId: actor.id }
        const { id } = tx
          .insert(expenses)
          .values({
            clientRef: input.clientRef, categoryId: categoryId(tx, input.category), amount: input.amountMillimes,
            description: input.description, businessDate: input.date, ...when
          })
          .returning({ id: expenses.id })
          .get()
        if (input.fromDrawer) {
          moveCash(tx, { amount: -input.amountMillimes, reason: `Dépense : ${input.category}`, expenseId: id, businessDate: today, ...when })
        }
        recordAudit(tx, {
          at: now(), actor, action: 'expense.created', entity: { type: 'expense', id, label: input.category },
          after: {
            montant: formatMoney(input.amountMillimes, readSettings(tx).currency), date: input.date,
            ...(input.description && { description: input.description }), caisse: input.fromDrawer
          }
        })
      })
    },

    /**
     * The opposite amount, on the same day: that day's figures are right again.
     * The drawer is corrected only if it has not been counted since.
     */
    cancelExpense(actor: Actor, id: number): void {
      requirePermission(actor, 'finance.manage')
      requireFeature(actor, 'finance')
      db.write((tx) => {
        const row = tx
          .select({ expense: expenses, category: expenseCategories.name })
          .from(expenses)
          .innerJoin(expenseCategories, eq(expenseCategories.id, expenses.categoryId))
          .where(eq(expenses.id, id))
          .get()
        if (!row || row.expense.cancelsId !== null) throw new AppError('NOT_FOUND', 'Dépense introuvable.')
        const { expense, category } = row
        if (tx.select({ id: expenses.id }).from(expenses).where(eq(expenses.cancelsId, id)).get()) {
          throw new AppError('CONFLICT', 'Cette dépense est déjà annulée.')
        }
        const when = { at: now().getTime(), userId: actor.id }
        const { id: reversalId } = tx
          .insert(expenses)
          .values({
            categoryId: expense.categoryId, amount: -expense.amount, description: expense.description,
            businessDate: expense.businessDate, cancelsId: id, ...when
          })
          .returning({ id: expenses.id })
          .get()
        const paid = tx.select().from(cashMovements).where(eq(cashMovements.expenseId, id)).get()
        const corrected = !!paid && paid.sessionId === openSession(tx)?.id
        if (corrected) {
          moveCash(tx, {
            amount: expense.amount, reason: `Dépense annulée : ${category}`, expenseId: reversalId, businessDate: businessDate(now()), ...when
          })
        }
        recordAudit(tx, {
          at: now(), actor, action: 'expense.cancelled', entity: { type: 'expense', id, label: category },
          after: {
            montant: formatMoney(expense.amount, readSettings(tx).currency), date: expense.businessDate,
            ...(paid && { caisse: corrected ? 'corrigée' : 'déjà comptée, inchangée' })
          }
        })
      })
    }
  }
}
