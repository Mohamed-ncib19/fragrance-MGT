import { and, desc, eq, gte, like, lt, type SQL } from 'drizzle-orm'
import { localDayRange } from '@shared/dates'
import type { ParsedInputOf } from '@shared/ipc/contract'
import type { AuditPage } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { auditLogs } from '../db/schema'
import { requirePermission, type Actor } from './actor'

export interface AuditRecord {
  at: Date
  actor: Pick<Actor, 'id' | 'fullName'> | null
  /** Used when nobody is signed in, e.g. the name typed at a failed login. */
  actorName?: string
  /** "domain.what_happened", past tense. */
  action: string
  entity?: { type: string; id: number; label: string }
  before?: unknown
  after?: unknown
}

/**
 * Takes a transaction, not a connection: an operation and its trace are saved
 * together or not at all. Never pass a password or a hash.
 */
export function recordAudit(tx: Tx, record: AuditRecord): void {
  tx.insert(auditLogs)
    .values({
      at: record.at.getTime(),
      action: record.action,
      actorId: record.actor?.id ?? null,
      actorName: record.actor?.fullName ?? record.actorName ?? 'Système',
      entityType: record.entity?.type ?? null,
      entityId: record.entity?.id ?? null,
      entityLabel: record.entity?.label ?? null,
      before: record.before ?? null,
      after: record.after ?? null
    })
    .run()
}

export function listAudit(q: Queryable, actor: Actor, query: ParsedInputOf<'audit.list'>): AuditPage {
  requirePermission(actor, 'audit.view')
  const filters: SQL[] = []
  if (query.domain) filters.push(like(auditLogs.action, `${query.domain}.%`))
  if (query.actorId) filters.push(eq(auditLogs.actorId, query.actorId))
  if (query.from) filters.push(gte(auditLogs.at, localDayRange(query.from)[0]))
  if (query.to) filters.push(lt(auditLogs.at, localDayRange(query.to)[1]))
  if (query.beforeId) filters.push(lt(auditLogs.id, query.beforeId))

  const rows = q
    .select()
    .from(auditLogs)
    .where(and(...filters))
    .orderBy(desc(auditLogs.id))
    .limit(query.limit + 1)
    .all()
  // Costs, expenses and drawer counts stay with those who may see them.
  const seesAmounts = actor.permissions.has('finance.view')
  const entries = rows
    .slice(0, query.limit)
    .map((row) => (seesAmounts || !/^(cost|expense|cash)\./.test(row.action) ? row : { ...row, before: null, after: null }))
  return {
    entries,
    nextBeforeId: rows.length > query.limit ? (entries.at(-1)?.id ?? null) : null
  }
}
