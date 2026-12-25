import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { isHealthy, type Sqlite } from './connection'

const TABLE = '__drizzle_migrations'

export class DatabaseTooNewError extends Error {}
export class MigrationError extends Error {}

export interface MigrationReport {
  applied: number
  /** Copy made before touching a database that already held tables. */
  safetyCopy: string | null
}

function appliedStamps(sqlite: Sqlite): number[] {
  const exists = sqlite
    .prepare(`select 1 from sqlite_master where type = 'table' and name = ?`)
    .get(TABLE)
  if (!exists) return []
  return sqlite.prepare(`select created_at from ${TABLE} order by created_at`).pluck().all() as number[]
}

export function schemaVersion(sqlite: Sqlite): number {
  return appliedStamps(sqlite).length
}

/** Consistent copy of an open database, opened again to prove it is readable. */
export function copyDatabase(sqlite: Sqlite, target: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  sqlite.prepare('VACUUM INTO ?').run(target)
  const copy = new Database(target, { readonly: true })
  try {
    if (!isHealthy(copy)) throw new MigrationError('La copie de sécurité est illisible')
  } finally {
    copy.close()
  }
}

export function migrate(
  sqlite: Sqlite,
  options: {
    migrationsDir: string
    /** Null when the database is itself a copy: nothing to protect. */
    backupsDir: string | null
    now: Date
  }
): MigrationReport {
  const files = readMigrationFiles({ migrationsFolder: options.migrationsDir })
  const applied = appliedStamps(sqlite)
  const known = new Set(files.map((f) => f.folderMillis))
  if (applied.some((stamp) => !known.has(stamp))) {
    throw new DatabaseTooNewError('Database written by a newer version')
  }

  const done = new Set(applied)
  const pending = files.filter((f) => !done.has(f.folderMillis))
  if (pending.length === 0) return { applied: 0, safetyCopy: null }

  let safetyCopy: string | null = null
  if (applied.length > 0 && options.backupsDir) {
    const stamp = options.now.toISOString().replace(/[:.]/g, '-')
    safetyCopy = path.join(options.backupsDir, `avant-migration-${stamp}.sqlite`)
    copyDatabase(sqlite, safetyCopy)
  }

  // SQLite ignores this pragma inside a transaction, and table rebuilds need it
  // off. References are checked below, before anything is committed.
  sqlite.pragma('foreign_keys = OFF')
  try {
    sqlite
      .transaction(() => {
        sqlite.exec(
          `create table if not exists ${TABLE} (id integer primary key autoincrement, hash text not null, created_at numeric)`
        )
        const record = sqlite.prepare(`insert into ${TABLE} (hash, created_at) values (?, ?)`)
        for (const file of pending) {
          for (const statement of file.sql) if (statement.trim()) sqlite.exec(statement)
          record.run(file.hash, file.folderMillis)
        }
        const broken = sqlite.pragma('foreign_key_check') as unknown[]
        if (broken.length > 0) throw new Error(`${broken.length} broken reference(s)`)
      })
      .immediate()
  } catch (error) {
    throw new MigrationError((error as Error).message, { cause: error })
  } finally {
    sqlite.pragma('foreign_keys = ON')
  }
  return { applied: pending.length, safetyCopy }
}
