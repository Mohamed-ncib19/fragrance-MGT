import { and, desc, eq, gte, lt, lte, sql, type SQL } from 'drizzle-orm'
import { businessDate } from '@shared/dates'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { formatMoney } from '@shared/money'
import { AppError } from '@shared/result'
import type { CashFlows, CashSession, CashSessionPage, CashState } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { businessSettings, cashMovements, cashSessions } from '../db/schema'
import { requireFeature, requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { readSettings } from './settings'

/**
 * The cash drawer. What it should hold is always added up from what was
 * recorded while it was open; only the evening count is typed in.
 */
export const openSession = (q: Queryable): typeof cashSessions.$inferSelect | undefined =>
  q.select().from(cashSessions).where(eq(cashSessions.isOpen, true)).get()

function flowsOf(q: Queryable, sessionId: number): CashFlows {
  return q.get<CashFlows>(sql`
    select
      (select coalesce(sum(amount_millimes), 0) from payments where session_id = ${sessionId} and direction = 'in') as sales,
      (select coalesce(sum(amount_millimes), 0) from payments where session_id = ${sessionId} and direction = 'out') as refunds,
      (select coalesce(sum(amount_millimes), 0) from cash_movements where session_id = ${sessionId} and expense_id is null and amount_millimes > 0) as entries,
      (select coalesce(-sum(amount_millimes), 0) from cash_movements where session_id = ${sessionId} and expense_id is null and amount_millimes < 0) as withdrawals,
      (select coalesce(-sum(amount_millimes), 0) from cash_movements where session_id = ${sessionId} and expense_id is not null) as expenses`)
}

const contentOf = (opening: number, f: CashFlows): number => opening + f.sales - f.refunds + f.entries - f.withdrawals - f.expenses

/** Records money entering (+) or leaving (-) the open drawer. */
export function moveCash(
  tx: Tx, movement: Pick<typeof cashMovements.$inferInsert, 'clientRef' | 'amount' | 'reason' | 'expenseId' | 'at' | 'businessDate' | 'userId'>
): void {
  const session = openSession(tx)
  if (!session) throw new AppError('INVALID_STATE', "La caisse n'est pas ouverte.")
  const content = contentOf(session.opening, flowsOf(tx, session.id))
  if (movement.amount < 0 && content + movement.amount < 0) {
    const held = formatMoney(content, readSettings(tx).currency)
    throw new AppError('CONFLICT', `D'après les opérations enregistrées, la caisse contient ${held}.`, { amountMillimes: 'Plus que le contenu de la caisse' })
  }
  tx.insert(cashMovements).values({ ...movement, sessionId: session.id }).run()
}

export function cashService({ db, now }: ServiceContext) {
  /** Left at the last closing, plus what was sold since while nobody had opened. */
  const expectedOpening = (q: Queryable): number | null => {
    const last = q.select().from(cashSessions).where(eq(cashSessions.isOpen, false)).orderBy(desc(cashSessions.id)).limit(1).get()
    if (!last) return null
    // Turned off and on again since: what the drawer went through is not known.
    const countedSince = q.select({ at: businessSettings.cashSince }).from(businessSettings).get()?.at ?? 0
    if (last.closedAt! < countedSince) return null
    const { since } = q.get<{ since: number }>(sql`
      select coalesce(sum(case direction when 'in' then amount_millimes else -amount_millimes end), 0) as since
      from payments where session_id is null and at >= ${last.closedAt}`)
    return last.left! + since
  }

  const read = (q: Queryable, where: SQL | undefined, limit: number): CashSession[] =>
    q
      .select({
        session: cashSessions,
        openedByName: sql<string>`(select full_name from users where id = cash_sessions.opened_by)`,
        closedByName: sql<string | null>`(select full_name from users where id = cash_sessions.closed_by)`
      })
      .from(cashSessions)
      .where(where)
      .orderBy(desc(cashSessions.id))
      .limit(limit)
      .all()
      .map(({ session: s, openedByName, closedByName }) => {
        const flows = flowsOf(q, s.id)
        return {
          id: s.id, businessDate: s.businessDate, openedAt: s.openedAt, openedByName, openingMillimes: s.opening,
          openingDifference: s.openingExpected === null ? null : s.opening - s.openingExpected,
          closedAt: s.closedAt, closedByName, flows, expectedMillimes: s.expected ?? contentOf(s.opening, flows),
          countedMillimes: s.counted, differenceMillimes: s.counted === null ? null : s.counted - s.expected!,
          leftMillimes: s.left, note: s.note
        }
      })

  return {
    state(actor: Actor): CashState {
      requirePermission(actor, 'cash.manage')
      const q = db.orm
      const [open] = read(q, eq(cashSessions.isOpen, true), 1)
      if (!open) return { open: null, expectedOpening: expectedOpening(q) }
      // Whoever counts without that right does not know what to find.
      const seesAmounts = actor.permissions.has('finance.view')
      const { id, businessDate: day, openedAt, openedByName, openingMillimes, flows, expectedMillimes } = open
      return {
        open: {
          id, businessDate: day, openedAt, openedByName, openingMillimes,
          flows: seesAmounts ? flows : null, expectedMillimes: seesAmounts ? expectedMillimes : null
        },
        expectedOpening: null
      }
    },

    open(actor: Actor, input: ParsedInputOf<'cash.open'>): void {
      requirePermission(actor, 'cash.manage')
      db.write((tx) => {
        if (tx.select({ id: cashSessions.id }).from(cashSessions).where(eq(cashSessions.clientRef, input.clientRef)).get()) return
        if (openSession(tx)) throw new AppError('CONFLICT', 'La caisse est déjà ouverte.')
        const expected = expectedOpening(tx)
        const day = businessDate(now())
        const { id } = tx
          .insert(cashSessions)
          .values({
            clientRef: input.clientRef, isOpen: true, businessDate: day, openedAt: now().getTime(), openedBy: actor.id,
            opening: input.openingMillimes, openingExpected: expected, note: input.note
          })
          .returning({ id: cashSessions.id })
          .get()
        const { currency } = readSettings(tx)
        recordAudit(tx, {
          at: now(), actor, action: 'cash.opened', entity: { type: 'cash_session', id, label: day },
          after: {
            montant: formatMoney(input.openingMillimes, currency),
            ...(expected !== null && expected !== input.openingMillimes && { attendu: formatMoney(expected, currency) }),
            ...(input.note && { note: input.note })
          }
        })
      })
    },

    /** The difference is recorded as it is found; nothing is adjusted to hide it. */
    close(actor: Actor, input: ParsedInputOf<'cash.close'>): { differenceMillimes: number | null } {
      requirePermission(actor, 'cash.manage')
      return db.write((tx) => {
        const session = openSession(tx)
        if (session?.id !== input.id) throw new AppError('CONFLICT', 'Cette caisse est déjà fermée.')
        const expected = contentOf(session.opening, flowsOf(tx, session.id))
        const note = [session.note, input.note].filter(Boolean).join('\n')
        tx.update(cashSessions)
          .set({
            isOpen: false, closedAt: now().getTime(), closedBy: actor.id, expected, counted: input.countedMillimes, left: input.leftMillimes, note
          })
          .where(eq(cashSessions.id, session.id))
          .run()
        const { currency } = readSettings(tx)
        const difference = input.countedMillimes - expected
        recordAudit(tx, {
          at: now(), actor, action: 'cash.closed', entity: { type: 'cash_session', id: session.id, label: session.businessDate },
          after: {
            attendu: formatMoney(expected, currency), compte: formatMoney(input.countedMillimes, currency),
            ecart: formatMoney(difference, currency), laisse: formatMoney(input.leftMillimes, currency), ...(input.note && { note: input.note })
          }
        })
        return { differenceMillimes: actor.permissions.has('finance.view') ? difference : null }
      })
    },

    move(actor: Actor, input: ParsedInputOf<'cash.move'>): void {
      requirePermission(actor, 'finance.manage')
      requireFeature(actor, 'cash')
      db.write((tx) => {
        if (tx.select({ id: cashMovements.id }).from(cashMovements).where(eq(cashMovements.clientRef, input.clientRef)).get()) return
        const amount = input.direction === 'in' ? input.amountMillimes : -input.amountMillimes
        moveCash(tx, {
          clientRef: input.clientRef, amount, reason: input.reason, at: now().getTime(), businessDate: businessDate(now()), userId: actor.id
        })
        recordAudit(tx, {
          at: now(), actor, action: input.direction === 'in' ? 'cash.entered' : 'cash.withdrawn',
          after: { montant: formatMoney(input.amountMillimes, readSettings(tx).currency), raison: input.reason }
        })
      })
    },

    sessions(actor: Actor, query: ParsedInputOf<'cash.sessions'>): CashSessionPage {
      requirePermission(actor, 'finance.view')
      requireFeature(actor, 'cash')
      const filters: SQL[] = []
      if (query.from) filters.push(gte(cashSessions.businessDate, query.from))
      if (query.to) filters.push(lte(cashSessions.businessDate, query.to))
      if (query.beforeId) filters.push(lt(cashSessions.id, query.beforeId))
      const rows = read(db.orm, and(...filters), query.limit + 1)
      const entries = rows.slice(0, query.limit)
      return { entries, nextBeforeId: rows.length > query.limit ? (entries.at(-1)?.id ?? null) : null }
    }
  }
}
