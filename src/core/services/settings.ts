import { eq } from 'drizzle-orm'
import { AppError } from '@shared/result'
import type { Settings } from '@shared/schemas'
import type { SettingsView } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { attachments, businessSettings } from '../db/schema'
import { requirePermission, type Actor } from './actor'
import type { attachmentService } from './attachments'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'

export function readSettings(q: Queryable): Settings {
  const row = q.select().from(businessSettings).get()
  if (!row) throw new AppError('INVALID_STATE', "La boutique n'est pas encore configurée.")
  const { id: _id, updatedAt: _updatedAt, backupFolder: _backupFolder, whatsappPhone: _whatsappPhone, disabledFeatures: _disabled, cashSince: _cashSince, ...settings } = row
  return settings
}

export function assertLogoExists(tx: Tx, logoId: number | null): void {
  if (logoId === null) return
  const found = tx.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, logoId)).get()
  if (!found) throw new AppError('VALIDATION', 'Le logo est introuvable. Choisissez-le de nouveau.')
}

export function settingsService(
  { db, now }: ServiceContext,
  files: ReturnType<typeof attachmentService>
) {
  const view = (settings: Settings): SettingsView => ({ ...settings, logo: files.dataUrl(settings.logoId) })

  return {
    get: (): SettingsView => view(readSettings(db.orm)),

    update(actor: Actor, input: Settings): SettingsView {
      requirePermission(actor, 'settings.manage')
      const saved = db.write((tx) => {
        const before = readSettings(tx)
        assertLogoExists(tx, input.logoId)
        const changed = (Object.keys(input) as (keyof Settings)[]).filter((k) => input[k] !== before[k])
        if (changed.length === 0) return before
        tx.update(businessSettings).set({ ...input, updatedAt: now().getTime() }).run()
        const pick = (s: Settings) => Object.fromEntries(changed.map((k) => [k, s[k]]))
        recordAudit(tx, { at: now(), actor, action: 'settings.updated', before: pick(before), after: pick(input) })
        return readSettings(tx)
      })
      return view(saved)
    }
  }
}
