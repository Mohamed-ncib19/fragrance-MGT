import fs from 'node:fs'
import path from 'node:path'
import { and, desc, eq, isNull } from 'drizzle-orm'
import { businessDate } from '@shared/dates'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { AppError } from '@shared/result'
import type { BackupKind, BackupState, ExportedFile } from '@shared/types'
import type { Desktop } from '../app/application'
import { BACKUP_EXTENSION, DATABASE_ENTRY, fingerprint, readArchive, writeArchive } from '../backup/archive'
import { copyDatabase, schemaVersion } from '../db/migrate'
import { attachments, backups, businessSettings } from '../db/schema'
import { requirePermission, type Actor } from './actor'
import type { attachmentService } from './attachments'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { fileProblem } from './files'

/** Automatic backups kept in each folder. The others are never deleted. */
export const KEPT_AUTOMATIC = 30
const LISTED = 60
const DAY_MS = 86_400_000
/** A network folder that is switched off can take a minute to say so. */
const PATIENCE_MS = 3000

const NAMES: Record<BackupKind, string> = {
  manual: 'FragDesk', auto: 'FragDesk auto', restore: 'FragDesk avant restauration', migration: 'FragDesk avant migration', update: 'FragDesk avant mise à jour'
}
const two = (n: number): string => String(n).padStart(2, '0')
const nameFor = (kind: BackupKind, at: Date): string =>
  `${NAMES[kind]} ${businessDate(at)} ${two(at.getHours())}h${two(at.getMinutes())}`

/** Names in a folder, or null when it cannot be reached soon enough. */
export async function namesIn(folder: string): Promise<Set<string> | null> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), PATIENCE_MS)
  })
  const names = fs.promises.readdir(folder).then((list) => new Set(list), () => null)
  return Promise.race([names, late]).finally(() => clearTimeout(timer))
}

const isInside = (child: string, parent: string): boolean => {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** Synchronised folders sit on the same disk but are copied elsewhere by their own program. */
const SYNCHRONISED = /onedrive|google ?drive|mon drive|my drive|dropbox|icloud/i
export const isOutside = (folder: string, root: string): boolean =>
  !isInside(folder, root) &&
  (path.parse(path.resolve(folder)).root.toLowerCase() !== path.parse(path.resolve(root)).root.toLowerCase() || SYNCHRONISED.test(folder))

export function backupService(
  { db, paths, now }: ServiceContext, files: ReturnType<typeof attachmentService>, desktop: Desktop, version: string
) {
  /** One at a time: they share a working folder. */
  let queue: Promise<unknown> = Promise.resolve()
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(work)
    queue = result.catch(() => undefined)
    return result
  }

  const settings = () => {
    const row = db.orm
      .select({ autoBackup: businessSettings.autoBackup, folder: businessSettings.backupFolder, whatsappPhone: businessSettings.whatsappPhone, boutique: businessSettings.name })
      .from(businessSettings)
      .get()
    if (!row) throw new AppError('INVALID_STATE', "La boutique n'est pas encore configurée.")
    return row
  }

  type Row = typeof backups.$inferInsert
  const record = (row: Omit<Row, 'at'>, actor: Actor | null = null, purpose: Record<string, string> = {}): void =>
    db.write((tx) => {
      tx.insert(backups).values({ at: now().getTime(), ...row }).run()
      if (actor && row.kind === 'manual' && !row.error) {
        recordAudit(tx, { at: now(), actor, action: 'backup.created', after: { fichier: row.fileName, dossier: row.folder, ...purpose } })
      }
    })

  /** Builds a backup in the working folder and reads it again from end to end. */
  const pack = async (kind: BackupKind): Promise<string> => {
    fs.rmSync(paths.packing, { recursive: true, force: true })
    fs.mkdirSync(paths.packing, { recursive: true })
    const database = path.join(paths.packing, DATABASE_ENTRY)
    copyDatabase(db.sqlite, database)
    const content = [{ name: DATABASE_ENTRY, source: database }]
    for (const { id } of db.orm.select({ id: attachments.id }).from(attachments).all()) {
      const file = files.locate(id)?.file
      // A lost picture must not prevent the sales from being saved.
      if (file && fs.existsSync(file)) content.push({ name: `attachments/${path.basename(file)}`, source: file })
    }
    const archive = path.join(paths.packing, `sauvegarde.${BACKUP_EXTENSION}`)
    await writeArchive(
      archive, { createdAt: now(), kind, appVersion: version, schemaVersion: schemaVersion(db.sqlite), boutique: settings().boutique }, content
    )
    await readArchive(archive, null)
    fs.rmSync(database)
    return archive
  }

  /** Copies under a temporary name, compares, then gives the final name. */
  const deliver = async (archive: string, target: string): Promise<number> => {
    const partial = `${target}.partiel`
    try {
      await fs.promises.copyFile(archive, partial)
      const handle = await fs.promises.open(partial, 'r+')
      await handle.sync().finally(() => handle.close())
      const [wanted, written] = [await fingerprint(archive), await fingerprint(partial)]
      if (wanted.sha256 !== written.sha256) {
        throw new AppError('CONFLICT', 'La copie relue est différente. Le disque est peut-être défectueux : utilisez-en un autre.')
      }
      await fs.promises.rename(partial, target)
      return written.size
    } catch (error) {
      await fs.promises.rm(partial, { force: true }).catch(() => undefined)
      throw error
    }
  }

  /** A backup asked for by a person: written down whether it works or not. */
  const saveNow = async (actor: Actor, target: string, purpose?: Record<string, string>): Promise<ExportedFile> => {
    const place = { kind: 'manual' as const, folder: path.dirname(target), fileName: path.basename(target), byName: actor.fullName }
    try {
      const sizeBytes = await deliver(await pack('manual'), target)
      record({ ...place, sizeBytes }, actor, purpose)
      return { name: place.fileName }
    } catch (error) {
      const problem = fileProblem(error)
      record({ ...place, error: problem?.message ?? "Une erreur inattendue s'est produite." })
      throw problem ?? error
    }
  }

  const freeName = (kind: BackupKind, taken: Set<string>): string => {
    const base = nameFor(kind, now())
    for (let n = 1; ; n++) {
      const name = `${base}${n > 1 ? ` (${n})` : ''}.${BACKUP_EXTENSION}`
      if (!taken.has(name)) return name
    }
  }

  const listLocal = async (): Promise<Set<string>> => {
    fs.mkdirSync(paths.backups, { recursive: true })
    return (await namesIn(paths.backups)) ?? new Set()
  }

  const automatic = (folder: string) =>
    db.orm.select().from(backups).where(and(eq(backups.kind, 'auto'), eq(backups.folder, folder))).orderBy(desc(backups.at), desc(backups.id))

  const isDue = (folder: string, frequency: 'daily' | 'weekly'): boolean => {
    const last = automatic(folder).all().find((row) => !row.error)
    if (!last) return true
    if (frequency === 'daily') return businessDate(new Date(last.at)) !== businessDate(now())
    return Math.abs(now().getTime() - last.at) >= 7 * DAY_MS
  }

  /** Once a day is enough: the schedule tries again every few minutes. */
  const recordFailure = (folder: string, error: unknown): void => {
    const last = automatic(folder).limit(1).get()
    if (last?.error && businessDate(new Date(last.at)) === businessDate(now())) return
    const message = fileProblem(error)?.message ?? "Une erreur inattendue s'est produite."
    record({ kind: 'auto', folder, fileName: '', error: message, byName: 'Système' })
  }

  /** Only files this application wrote itself as automatic backups. */
  const prune = async (folder: string): Promise<void> => {
    const old = automatic(folder).all().filter((row) => !row.error && !row.removedAt).slice(KEPT_AUTOMATIC)
    for (const row of old) {
      await fs.promises.rm(path.join(folder, row.fileName), { force: true })
      db.write((tx) => tx.update(backups).set({ removedAt: now().getTime() }).where(eq(backups.id, row.id)).run())
    }
  }

  return {
    async state(actor: Actor): Promise<BackupState> {
      requirePermission(actor, 'backups.manage')
      const { autoBackup, folder, whatsappPhone } = settings()
      const rows = db.orm.select().from(backups).where(isNull(backups.removedAt)).orderBy(desc(backups.at), desc(backups.id)).limit(LISTED).all()
      const folders = [...new Set([paths.backups, ...(folder ? [folder] : []), ...rows.map((r) => r.folder)])]
      const present = new Map(await Promise.all(folders.map(async (f) => [f, await namesIn(f)] as const)))
      const entries = rows.map(({ removedAt: _removedAt, ...row }) => ({
        ...row, isAvailable: !row.error && !!present.get(row.folder)?.has(row.fileName)
      }))
      return {
        autoBackup, folder, whatsappPhone, localFolder: paths.backups, entries,
        isFolderAvailable: !!folder && !!present.get(folder), isFolderOutside: !!folder && isOutside(folder, paths.root),
        lastSuccessAt: entries.find((e) => e.isAvailable)?.at ?? null,
        // An unplugged disk still holds its copy: that is where it should be.
        lastOutsideAt: entries.find((e) => !e.error && isOutside(e.folder, paths.root) && (e.isAvailable || !present.get(e.folder)))?.at ?? null
      }
    },

    /** Null when the person closed the dialog. */
    async create(actor: Actor): Promise<ExportedFile | null> {
      requirePermission(actor, 'backups.manage')
      const { folder } = settings()
      const names = folder ? await namesIn(folder) : null
      const name = freeName('manual', names ?? new Set())
      const target = await desktop.pickSave(names && folder ? path.join(folder, name) : name, BACKUP_EXTENSION)
      if (!target) return null
      return exclusive(() => saveNow(actor, target))
    },

    /**
     * Prepares a copy and opens the owner's conversation beside it. No web page can
     * be handed a file: the person drops it in, and only they know it was sent. It
     * therefore counts as a copy on this computer, not as one kept elsewhere.
     */
    async whatsapp(actor: Actor, { phone }: ParsedInputOf<'backups.whatsapp'>): Promise<ExportedFile> {
      requirePermission(actor, 'backups.manage')
      const before = settings().whatsappPhone
      if (before !== phone) {
        db.write((tx) => {
          tx.update(businessSettings).set({ whatsappPhone: phone, updatedAt: now().getTime() }).run()
          recordAudit(tx, { at: now(), actor, action: 'backup.configured', before: { whatsapp: before }, after: { whatsapp: phone } })
        })
      }
      const file = await exclusive(async () => saveNow(actor, path.join(paths.backups, freeName('manual', await listLocal())), { whatsapp: phone }))
      try {
        await desktop.openWhatsApp(phone)
      } catch {
        throw new AppError('CONFLICT', `Votre copie « ${file.name} » est prête, mais WhatsApp Web ne s'est pas ouvert. Ouvrez web.whatsapp.com dans votre navigateur.`)
      }
      // Last, so that the file is in front of the browser.
      desktop.showFile(path.join(paths.backups, file.name))
      return file
    },

    /** Copy kept on this computer before a restoration. Fails rather than doing without. */
    keep(kind: 'restore' | 'update', actor: Actor | null): Promise<string> {
      return exclusive(async () => {
        const fileName = freeName(kind, await listLocal())
        const sizeBytes = await deliver(await pack(kind), path.join(paths.backups, fileName))
        record({ kind, folder: paths.backups, fileName, sizeBytes, byName: actor?.fullName ?? 'Système' })
        return fileName
      })
    },

    /** The database was copied by the change of version itself; this lists it. */
    recordMigrationCopy(file: string): void {
      record({
        kind: 'migration', folder: path.dirname(file), fileName: path.basename(file), sizeBytes: fs.statSync(file).size, byName: 'Système'
      })
    },

    /** Called regularly. Does nothing when no backup is due. */
    runDue(): Promise<void> {
      return exclusive(async () => {
        const { autoBackup, folder } = settings()
        if (autoBackup === 'off') return
        const due: { folder: string; names: Set<string> }[] = []
        for (const place of [paths.backups, folder]) {
          if (!place || !isDue(place, autoBackup)) continue
          const names = place === paths.backups ? await listLocal() : await namesIn(place)
          if (names) due.push({ folder: place, names })
          else recordFailure(place, Object.assign(new Error('unreachable'), { code: 'ENODEV' }))
        }
        if (due.length === 0) return
        let archive: string
        try {
          archive = await pack('auto')
        } catch (error) {
          recordFailure(paths.backups, error)
          throw error
        }
        for (const place of due) {
          try {
            const fileName = freeName('auto', place.names)
            const sizeBytes = await deliver(archive, path.join(place.folder, fileName))
            record({ kind: 'auto', folder: place.folder, fileName, sizeBytes, byName: 'Système' })
            await prune(place.folder)
          } catch (error) {
            recordFailure(place.folder, error)
          }
        }
        fs.rmSync(paths.packing, { recursive: true, force: true })
      })
    },

    configure(actor: Actor, { autoBackup }: ParsedInputOf<'backups.configure'>): void {
      requirePermission(actor, 'backups.manage')
      const before = settings().autoBackup
      if (before === autoBackup) return
      db.write((tx) => {
        tx.update(businessSettings).set({ autoBackup, updatedAt: now().getTime() }).run()
        recordAudit(tx, { at: now(), actor, action: 'backup.configured', before: { autoBackup: before }, after: { autoBackup } })
      })
    },

    /** Null stops copying to a second place. Files already there stay. */
    async setFolder(actor: Actor, folder: string | null): Promise<void> {
      requirePermission(actor, 'backups.manage')
      const before = settings().folder
      if (before === folder) return
      if (folder) {
        if (isInside(folder, paths.root)) {
          throw new AppError('VALIDATION', "Ce dossier est déjà celui de l'application. Choisissez-en un sur un autre disque.")
        }
        const probe = path.join(folder, `.fragdesk-${now().getTime()}`)
        try {
          await fs.promises.writeFile(probe, '')
          await fs.promises.rm(probe)
        } catch (error) {
          throw fileProblem(error) ? new AppError('CONFLICT', "L'application ne peut pas écrire dans ce dossier. Choisissez-en un autre.") : error
        }
      }
      db.write((tx) => {
        tx.update(businessSettings).set({ backupFolder: folder, updatedAt: now().getTime() }).run()
        recordAudit(tx, { at: now(), actor, action: 'backup.configured', before: { dossier: before }, after: { dossier: folder } })
      })
    },

    /** File of a listed backup. */
    locate(actor: Actor, id: number): string {
      requirePermission(actor, 'backups.manage')
      const row = db.orm.select().from(backups).where(eq(backups.id, id)).get()
      if (!row || row.error || row.removedAt) throw new AppError('NOT_FOUND', "Cette sauvegarde n'existe plus.")
      return path.join(row.folder, row.fileName)
    }
  }
}
