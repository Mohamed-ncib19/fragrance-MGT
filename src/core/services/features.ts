import { eq } from 'drizzle-orm'
import { FEATURE_KEYS, FEATURE_LABELS, type FeatureKey } from '@shared/features'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import type { Tx } from '../db/connection'
import { bottleSizes, businessSettings, cashSessions } from '../db/schema'
import { requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'

/** Why it cannot be turned off now: it would leave something running that nobody could see. */
function keptOn(tx: Tx, feature: FeatureKey): string | null {
  if (feature === 'cash' && tx.select({ id: cashSessions.id }).from(cashSessions).where(eq(cashSessions.isOpen, true)).get()) {
    return "La caisse est ouverte. Comptez-la et fermez-la d'abord."
  }
  if (feature === 'supplies') {
    const sizes = tx.select({ volume: bottleSizes.volumeMilli }).from(bottleSizes).where(eq(bottleSizes.deductBottle, true)).orderBy(bottleSizes.volumeMilli).all()
    if (sizes.length > 0) {
      const names = sizes.map((s) => formatQuantity(s.volume, 'ml')).join(', ')
      return `Chaque vente retire un flacon vide (${names}). Arrêtez d'abord ce suivi dans « Parfums et stock », bouton « Volumes des flacons ».`
    }
  }
  return null
}

export function featureService({ db, now }: ServiceContext) {
  return {
    set(actor: Actor, { feature, enabled }: ParsedInputOf<'settings.setFeature'>): void {
      requirePermission(actor, 'settings.manage')
      db.write((tx) => {
        const disabled = new Set(tx.select({ keys: businessSettings.disabledFeatures }).from(businessSettings).get()?.keys)
        if (disabled.has(feature) !== enabled) return
        const reason = enabled ? null : keptOn(tx, feature)
        if (reason) throw new AppError('INVALID_STATE', reason)
        if (enabled) disabled.delete(feature)
        else disabled.add(feature)
        tx.update(businessSettings)
          .set({
            disabledFeatures: FEATURE_KEYS.filter((key) => disabled.has(key)), updatedAt: now().getTime(),
            // What went through the drawer meanwhile was not counted: the next opening starts afresh.
            ...(feature === 'cash' && enabled && { cashSince: now().getTime() })
          })
          .run()
        recordAudit(tx, { at: now(), actor, action: enabled ? 'settings.feature_on' : 'settings.feature_off', after: { fonction: FEATURE_LABELS[feature] } })
      })
    }
  }
}
