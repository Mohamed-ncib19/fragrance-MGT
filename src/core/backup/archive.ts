import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Transform, Writable, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import * as yauzl from 'yauzl'
import * as yazl from 'yazl'
import { z } from 'zod'
import { AppError } from '@shared/result'
import type { BackupKind } from '@shared/types'
import { fileProblem } from '../services/files'

/**
 * A `.fragdesk` file is an ordinary ZIP, so that the boutique can always open
 * it without this application:
 *
 *   manifest.json                 format version, origin, size and SHA-256 of the rest
 *   database.sqlite               full copy of the database
 *   attachments/<sha256>.<ext>    pictures
 */
export const BACKUP_EXTENSION = 'fragdesk'
/** Written until 0.5.0, still read. */
export const OLD_BACKUP_EXTENSION = 'miskbackup'
export const FORMAT_VERSION = 1
export const DATABASE_ENTRY = 'database.sqlite'
const MANIFEST_ENTRY = 'manifest.json'
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024
const IMAGE_ENTRY = /^attachments\/([0-9a-f]{64})\.(?:png|jpg|webp)$/

const manifestSchema = z.object({
  // Of before the change of name: it is what makes older backups readable, and it stays.
  application: z.literal('misk-fragrance'),
  format: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  files: z.array(z.object({ name: z.string(), size: z.number().int().min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/) }))
})
export type Manifest = z.infer<typeof manifestSchema>

/** Written for whoever opens the file by hand; never trusted when reading. */
export interface Origin {
  createdAt: Date
  kind: BackupKind
  appVersion: string
  schemaVersion: number
  boutique: string
}

export const notABackup = (): AppError => new AppError('VALIDATION', "Ce fichier n'est pas une sauvegarde FragDesk.")
const damaged = (): AppError =>
  new AppError('VALIDATION', 'Cette sauvegarde est endommagée ou incomplète. Choisissez-en une autre.')

/** Hash and size of what goes through, kept on disk when a target is given. */
async function consume(source: NodeJS.ReadableStream, target: string | null): Promise<{ sha256: string; size: number }> {
  const hash = createHash('sha256')
  let size = 0
  const measure = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk)
      size += chunk.length
      done(null, chunk)
    }
  })
  const sink = target
    ? fs.createWriteStream(target, { flags: 'wx', flush: true })
    : new Writable({ write: (_chunk, _encoding, done) => done() })
  await pipeline(source, measure, sink)
  return { sha256: hash.digest('hex'), size }
}

export const fingerprint = (file: string): Promise<{ sha256: string; size: number }> => consume(fs.createReadStream(file), null)

export async function writeArchive(
  target: string, origin: Origin, files: { name: string; source: string }[]
): Promise<void> {
  const listed: Manifest['files'] = []
  for (const { name, source } of files) listed.push({ name, ...(await fingerprint(source)) })
  const manifest = {
    application: 'misk-fragrance', format: FORMAT_VERSION, ...origin, createdAt: origin.createdAt.toISOString(), files: listed
  }

  const zip = new yazl.ZipFile()
  // A picture that vanished meanwhile is reported here, not by the stream.
  const output = zip.outputStream as Readable
  zip.on('error', (error: Error) => output.destroy(error))
  zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2)), MANIFEST_ENTRY)
  // Pictures are already compressed.
  for (const { name, source } of files) zip.addFile(source, name, { compress: name === DATABASE_ENTRY })
  zip.end()
  await pipeline(output, fs.createWriteStream(target, { flush: true }))
}

/**
 * Reads a backup from end to end and compares every file with the manifest.
 * With a folder, also unpacks it there. Names inside the archive never become
 * paths: only the ones listed in this file are accepted.
 */
export async function readArchive(source: string, folder: string | null): Promise<Manifest> {
  let zip: yauzl.ZipFile | null = null
  try {
    zip = await yauzl.openPromise(source, { autoClose: false, strictFileNames: true })
    if (folder) fs.mkdirSync(path.join(folder, 'attachments'), { recursive: true })
    let manifest: Manifest | null = null
    const found = new Map<string, { sha256: string; size: number }>()
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName
      const content = await zip.openReadStreamPromise(entry)
      if (name === MANIFEST_ENTRY) {
        if (manifest || entry.uncompressedSize > MAX_MANIFEST_BYTES) throw damaged()
        manifest = parseManifest(await content.toArray())
        continue
      }
      const image = IMAGE_ENTRY.exec(name)
      if ((name !== DATABASE_ENTRY && !image) || found.has(name)) throw damaged()
      const result = await consume(content, folder && path.join(folder, name))
      if (image && image[1] !== result.sha256) throw damaged()
      found.set(name, result)
    }
    if (!manifest || !found.has(DATABASE_ENTRY) || manifest.files.length !== found.size) throw damaged()
    for (const { name, size, sha256 } of manifest.files) {
      const actual = found.get(name)
      if (actual?.sha256 !== sha256 || actual.size !== size) throw damaged()
    }
    return manifest
  } catch (error) {
    throw fileProblem(error) ?? damaged()
  } finally {
    zip?.close()
  }
}

function parseManifest(chunks: Buffer[]): Manifest {
  let content: unknown
  try {
    content = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw damaged()
  }
  if ((content as { application?: unknown } | null)?.application !== 'misk-fragrance') throw notABackup()
  // Checked first: a later format may well have another shape.
  if (Number((content as { format?: unknown }).format) > FORMAT_VERSION) {
    throw new AppError('VALIDATION', "Cette sauvegarde vient d'une version plus récente de FragDesk. Mettez l'application à jour, puis réessayez.")
  }
  const parsed = manifestSchema.safeParse(content)
  if (!parsed.success) throw damaged()
  return parsed.data
}
