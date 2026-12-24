import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import { AppError } from '@shared/result'
import type { LogoFile } from '@shared/types'
import { attachments } from '../db/schema'
import type { ServiceContext } from './context'

const MAX_IMAGE_BYTES = 2 * 1024 * 1024

/** Decided from the content; the file extension proves nothing. */
function imageType(bytes: Buffer): { mime: string; ext: string } | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', ext: 'png' }
  }
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { mime: 'image/jpeg', ext: 'jpg' }
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' }
  }
  return null
}

const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export function attachmentService({ db, paths, now }: ServiceContext) {
  const fileOf = (sha256: string, mime: string): string =>
    path.join(paths.attachments, `${sha256}.${EXTENSIONS[mime] ?? 'bin'}`)

  return {
    /** Copies an image chosen in the system dialog into the data folder. */
    addImage(source: string): LogoFile {
      const size = fs.statSync(source, { throwIfNoEntry: false })?.size
      if (size === undefined) throw new AppError('NOT_FOUND', "Ce fichier n'existe plus.")
      if (size > MAX_IMAGE_BYTES) throw new AppError('VALIDATION', 'Image trop lourde : 2 Mo maximum.')
      const bytes = fs.readFileSync(source)
      const type = imageType(bytes)
      if (!type) throw new AppError('VALIDATION', 'Format non reconnu. Choisissez une image PNG, JPEG ou WebP.')

      const sha256 = createHash('sha256').update(bytes).digest('hex')
      fs.mkdirSync(paths.attachments, { recursive: true })
      const target = fileOf(sha256, type.mime)
      if (!fs.existsSync(target)) {
        fs.writeFileSync(`${target}.tmp`, bytes)
        fs.renameSync(`${target}.tmp`, target)
      }
      const id = db.write((tx) => {
        const known = tx.select({ id: attachments.id }).from(attachments).where(eq(attachments.sha256, sha256)).get()
        return (
          known ??
          tx
            .insert(attachments)
            .values({
              sha256, fileName: path.basename(source), mimeType: type.mime, sizeBytes: bytes.length,
              createdAt: now().getTime()
            })
            .returning({ id: attachments.id })
            .get()
        ).id
      })
      return { id, dataUrl: `data:${type.mime};base64,${bytes.toString('base64')}` }
    },

    locate(id: number): { file: string; mime: string } | null {
      const row = db.orm.select().from(attachments).where(eq(attachments.id, id)).get()
      return row ? { file: fileOf(row.sha256, row.mimeType), mime: row.mimeType } : null
    },

    /** Null when there is no image or its file is gone: never blocks a screen. */
    dataUrl(id: number | null | undefined): string | null {
      if (!id) return null
      const row = db.orm.select().from(attachments).where(eq(attachments.id, id)).get()
      if (!row) return null
      try {
        return `data:${row.mimeType};base64,${fs.readFileSync(fileOf(row.sha256, row.mimeType)).toString('base64')}`
      } catch {
        return null
      }
    }
  }
}
