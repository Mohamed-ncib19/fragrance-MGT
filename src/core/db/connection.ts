import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'

export type Sqlite = Database.Database
export type Orm = BetterSQLite3Database<typeof schema>
export type Tx = Parameters<Parameters<Orm['transaction']>[0]>[0]
/** Accepts the connection or an open transaction. */
export type Queryable = Orm | Tx

export interface Db {
  sqlite: Sqlite
  orm: Orm
  /** Takes the write lock at once: all of it is saved, or none of it. */
  write<T>(work: (tx: Tx) => T): T
  close(): void
}

export function connect(file: string): Db {
  const sqlite = new Database(file)
  try {
    sqlite.pragma('journal_mode = WAL')
    // FULL: a sale confirmed on screen survives a power cut.
    sqlite.pragma('synchronous = FULL')
    sqlite.pragma('foreign_keys = ON')
    sqlite.pragma('busy_timeout = 5000')
  } catch (error) {
    sqlite.close()
    throw error
  }
  const orm = drizzle(sqlite, { schema })
  return {
    sqlite,
    orm,
    write: (work) => orm.transaction(work, { behavior: 'immediate' }),
    close: () => {
      if (sqlite.open) sqlite.close()
    }
  }
}

export function isHealthy(sqlite: Sqlite): boolean {
  try {
    return sqlite.pragma('quick_check(1)', { simple: true }) === 'ok'
  } catch {
    return false
  }
}
