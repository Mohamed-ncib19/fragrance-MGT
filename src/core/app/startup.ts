import fs from 'node:fs'
import path from 'node:path'
import type { StartupStatus } from '@shared/types'
import { connect, isHealthy, type Db } from '../db/connection'
import { DatabaseTooNewError, migrate } from '../db/migrate'
import { setupState } from '../db/schema'
import type { Logger } from './logger'
import type { AppPaths } from './paths'

export interface Startup {
  status: StartupStatus
  /** Open only when the data can be used. */
  db: Db | null
  /** Copy made because this start changed the database version. */
  safetyCopy?: string | null
}

/** Proof that this machine already had a finished installation. */
export function writeMarker(paths: AppPaths, now: Date): void {
  if (fs.existsSync(paths.marker)) return
  const temporary = `${paths.marker}.tmp`
  fs.writeFileSync(temporary, JSON.stringify({ setupCompletedAt: now.toISOString() }))
  fs.renameSync(temporary, paths.marker)
}

/**
 * Opens the database and says which screen comes first. An empty database is
 * created in one case only: no database and no trace of a previous one.
 */
export function start(paths: AppPaths, logger: Logger, now: Date): Startup {
  const size = fs.statSync(paths.database, { throwIfNoEntry: false })?.size
  const wasInstalled = fs.existsSync(paths.marker)
  if (wasInstalled && size === undefined) return { status: 'database_missing', db: null }
  if (wasInstalled && size === 0) return { status: 'database_corrupt', db: null }

  fs.mkdirSync(paths.dataDir, { recursive: true })
  let db: Db | null = null
  try {
    db = connect(paths.database)
    if (!isHealthy(db.sqlite)) throw new Error('quick_check failed')
  } catch (error) {
    logger.error('Database cannot be read', error)
    db?.close()
    return { status: 'database_corrupt', db: null }
  }

  let safetyCopy: string | null
  try {
    const report = migrate(db.sqlite, {
      migrationsDir: paths.migrations,
      backupsDir: paths.backups,
      now
    })
    safetyCopy = report.safetyCopy
    if (report.applied > 0) logger.info(`${report.applied} migration(s) applied`)
  } catch (error) {
    logger.error('Migration refused', error)
    db.close()
    return {
      status: error instanceof DatabaseTooNewError ? 'database_too_new' : 'migration_failed',
      db: null
    }
  }

  const setup = db.orm.select().from(setupState).get()
  if (setup?.completedAt) {
    // Rewritten if a crash happened between the last setup step and the marker.
    writeMarker(paths, now)
    return { status: 'ready', db, safetyCopy }
  }
  return { status: setup?.draft ? 'setup_in_progress' : 'fresh', db }
}

/**
 * Lets the user begin again after an explicit confirmation. The previous files
 * are renamed, never deleted.
 */
export function setAside(paths: AppPaths, now: Date): void {
  const target = path.join(paths.dataDir, `ancienne-base-${now.toISOString().replace(/[:.]/g, '-')}`)
  fs.mkdirSync(target, { recursive: true })
  for (const file of [paths.database, `${paths.database}-wal`, `${paths.database}-shm`, paths.marker]) {
    if (fs.existsSync(file)) fs.renameSync(file, path.join(target, path.basename(file)))
  }
}
