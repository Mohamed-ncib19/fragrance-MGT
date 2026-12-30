import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { count, eq, isNull, max } from 'drizzle-orm'
import { AppError } from '@shared/result'
import type { BackupPreview } from '@shared/types'
import type { AppPaths } from '../app/paths'
import { connect, isHealthy, type Db, type Queryable } from '../db/connection'
import { DatabaseTooNewError, migrate, schemaVersion } from '../db/migrate'
import { backups, businessSettings, customers, products, sales, setupState, users } from '../db/schema'
import type { Actor } from '../services/actor'
import { recordAudit } from '../services/audit'
import { fileProblem } from '../services/files'
import { DATABASE_ENTRY, notABackup, readArchive } from './archive'

/**
 * A restoration in three steps, each of which leaves the current data usable
 * if it fails:
 *
 * 1. `stage` unpacks and checks a copy, away from the live database.
 * 2. `prepare` brings over what must not go back in time, and signs the copy.
 * 3. `swap` puts it in place with one rename, and knows how to go back.
 */
export interface Staged {
  /** Prepared database, on the same disk as the live one. */
  database: string
  preview: BackupPreview
}

/** Copies made before a change of version are bare databases, without pictures. */
function formatOf(source: string): 'archive' | 'database' {
  // A folder can be dropped on the window as well as a file.
  if (!fs.statSync(source).isFile()) throw notABackup()
  const header = Buffer.alloc(16)
  const file = fs.openSync(source, 'r')
  try {
    fs.readSync(file, header, 0, 16, 0)
  } finally {
    fs.closeSync(file)
  }
  if (header.toString('latin1') === 'SQLite format 3\0') return 'database'
  if (header.readUInt32LE(0) === 0x04034b50) return 'archive'
  throw notABackup()
}

export async function stage(
  source: string, paths: AppPaths, live: Queryable | null, now: Date
): Promise<Staged> {
  fs.rmSync(paths.staging, { recursive: true, force: true })
  fs.mkdirSync(paths.staging, { recursive: true })
  const database = path.join(paths.staging, DATABASE_ENTRY)
  let createdAt: number
  let hasImages = true
  try {
    if (formatOf(source) === 'archive') {
      createdAt = Date.parse((await readArchive(source, paths.staging)).createdAt)
    } else {
      createdAt = fs.statSync(source).mtimeMs
      hasImages = false
      await fs.promises.copyFile(source, database)
      // A database set aside while in use keeps its last changes beside it.
      if (fs.existsSync(`${source}-wal`)) await fs.promises.copyFile(`${source}-wal`, `${database}-wal`)
    }
  } catch (error) {
    throw fileProblem(error) ?? error
  }
  return { database, preview: { ...inspect(database, paths, live, now), fileName: path.basename(source), createdAt, hasImages } }
}

/** Opens the copy, brings it to the current version and reads what it holds. */
function inspect(
  database: string, paths: AppPaths, live: Queryable | null, now: Date
): Omit<BackupPreview, 'fileName' | 'createdAt' | 'hasImages'> {
  const unreadable = new AppError('VALIDATION', 'Les données de cette sauvegarde ne peuvent pas être lues. Choisissez-en une autre.')
  let db: Db | null = null
  try {
    db = connect(database)
    if (!isHealthy(db.sqlite)) throw unreadable
    if (schemaVersion(db.sqlite) === 0) throw notABackup()
    migrate(db.sqlite, { migrationsDir: paths.migrations, backupsDir: null, now })
    const q = db.orm
    const settings = q.select({ name: businessSettings.name }).from(businessSettings).get()
    const owner = q.select({ id: users.id }).from(users).where(eq(users.isOwner, true)).get()
    if (!settings || !owner || !q.select().from(setupState).get()?.completedAt) {
      throw new AppError('VALIDATION', 'Cette sauvegarde ne contient pas de boutique configurée.')
    }
    const total = q.select({ n: count(), last: max(sales.at) }).from(sales).get()
    let missingSales: number | null = null
    if (live) {
      const kept = new Set(q.select({ ref: sales.clientRef }).from(sales).all().map((s) => s.ref))
      missingSales = live.select({ ref: sales.clientRef }).from(sales).all().filter((s) => !kept.has(s.ref)).length
    }
    return {
      token: randomUUID(), boutique: settings.name,
      products: q.select({ n: count() }).from(products).where(isNull(products.deletedAt)).get()?.n ?? 0,
      customers: q.select({ n: count() }).from(customers).where(isNull(customers.deletedAt)).get()?.n ?? 0,
      sales: total?.n ?? 0, lastSaleAt: total?.last ?? null, missingSales
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error instanceof DatabaseTooNewError) {
      throw new AppError('VALIDATION', "Cette sauvegarde vient d'une version plus récente de FragDesk. Mettez l'application à jour, puis réessayez.")
    }
    throw fileProblem(error) ?? unreadable
  } finally {
    db?.close()
  }
}

/**
 * Last changes to the copy before it goes live: the way backups are made and
 * their history stay those of today, and the restoration leaves its trace.
 */
export function prepare(
  staged: Staged, live: Queryable | null, trace: { actor: Actor | null; at: Date; safetyCopy: string | null }
): void {
  const db = connect(staged.database)
  try {
    db.write((tx) => {
      const current = live?.select().from(businessSettings).get()
      if (live && current) {
        tx.update(businessSettings).set({ autoBackup: current.autoBackup, backupFolder: current.backupFolder, whatsappPhone: current.whatsappPhone }).run()
        const key = (row: { at: number; folder: string; fileName: string }): string => `${row.at}|${row.folder}|${row.fileName}`
        const known = new Set(tx.select().from(backups).all().map(key))
        for (const { id: _id, ...row } of live.select().from(backups).orderBy(backups.id).all()) {
          if (!known.has(key(row))) tx.insert(backups).values(row).run()
        }
      }
      const { actor, at, safetyCopy } = trace
      const same = actor && tx.select().from(users).where(eq(users.id, actor.id)).get()
      recordAudit(tx, {
        // The account may not exist yet, or be someone else's, at that time.
        at, actor: actor && same?.username === actor.username ? actor : null, ...(actor && { actorName: actor.fullName }),
        action: 'backup.restored',
        after: {
          fichier: staged.preview.fileName, sauvegarde_du: new Date(staged.preview.createdAt).toISOString(),
          ...(safetyCopy && { sauvegarde_de_securite: safetyCopy })
        }
      })
    })
    leaveSingleFile(db)
  } finally {
    db.close()
  }
}

/** Everything in the database file itself, nothing left in a journal beside it. */
export function leaveSingleFile(db: Db): void {
  db.sqlite.pragma('wal_checkpoint(TRUNCATE)')
  if (db.sqlite.pragma('journal_mode = DELETE', { simple: true }) !== 'delete') {
    throw new AppError('CONFLICT', 'La base de données est encore utilisée. Fermez les autres fenêtres, puis réessayez.')
  }
}

/** Pictures are named after their content: adding them never changes another. */
export function copyImages(paths: AppPaths): void {
  const from = path.join(paths.staging, 'attachments')
  if (!fs.existsSync(from)) return
  fs.mkdirSync(paths.attachments, { recursive: true })
  for (const name of fs.readdirSync(from)) {
    const target = path.join(paths.attachments, name)
    fs.copyFileSync(path.join(from, name), `${target}.tmp`)
    renameOver(`${target}.tmp`, target)
  }
}

/** An antivirus may hold a file that was just written: give it a second. */
function renameOver(from: string, to: string): void {
  for (let attempt = 1; ; attempt++) {
    try {
      fs.renameSync(from, to)
      return
    } catch (error) {
      if (attempt === 10 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
    }
  }
}

const sidecars = (file: string): string[] => [file, `${file}-wal`, `${file}-shm`]

/**
 * Puts the prepared copy in place of the closed database. Returns the way back.
 *
 * A usable database was reduced to one file, so a single rename replaces it: a
 * power cut leaves either the old data or the new, never neither. A damaged one
 * is moved away first and kept.
 */
export function swap(paths: AppPaths, staged: Staged, isDamaged: boolean, now: Date): () => void {
  fs.mkdirSync(paths.dataDir, { recursive: true })
  const removeNew = (): void => sidecars(paths.database).forEach((file) => fs.rmSync(file, { force: true }))

  if (isDamaged) {
    const aside = path.join(paths.dataDir, `ancienne-base-${now.toISOString().replace(/[:.]/g, '-')}`)
    const present = sidecars(paths.database).filter((file) => fs.existsSync(file))
    if (present.length > 0) fs.mkdirSync(aside, { recursive: true })
    for (const file of present) renameOver(file, path.join(aside, path.basename(file)))
    const undo = (): void => {
      removeNew()
      for (const file of present) renameOver(path.join(aside, path.basename(file)), file)
    }
    try {
      renameOver(staged.database, paths.database)
    } catch (error) {
      undo()
      throw error
    }
    return undo
  }

  // A journal left by the old database would be replayed into the new one.
  if (fs.existsSync(`${paths.database}-wal`)) {
    throw new AppError('CONFLICT', 'La base de données est encore utilisée. Redémarrez l\'application, puis réessayez.')
  }
  const previous = path.join(paths.staging, 'precedente.sqlite')
  fs.copyFileSync(paths.database, previous)
  renameOver(staged.database, paths.database)
  return () => {
    removeNew()
    renameOver(previous, paths.database)
  }
}
