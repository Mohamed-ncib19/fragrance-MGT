import type { ParsedInputOf } from '@shared/ipc/contract'
import { DEFAULT_ROLES } from '@shared/permissions'
import { AppError } from '@shared/result'
import type { SetupDraft } from '@shared/schemas'
import { nameKey } from '@shared/text'
import { writeMarker } from '../app/startup'
import type { Tx } from '../db/connection'
import { businessSettings, rolePermissions, roles, setupState, users } from '../db/schema'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { hashSecret, newRecoveryCode, normalizeRecoveryCode } from './password'
import { assertLogoExists } from './settings'

export function setupService({ db, paths, now, passwordCost }: ServiceContext) {
  const assertPending = (tx: Tx): void => {
    const state = tx.select().from(setupState).get()
    const hasUser = tx.select({ id: users.id }).from(users).limit(1).get()
    if (state?.completedAt || hasUser) {
      throw new AppError('INVALID_STATE', 'La boutique est déjà configurée.')
    }
  }

  return {
    draft: (): SetupDraft | null => db.orm.select().from(setupState).get()?.draft ?? null,

    /** Lets the wizard resume after a crash or a power cut. */
    saveDraft(draft: SetupDraft): void {
      db.write((tx) => {
        assertPending(tx)
        const updatedAt = now().getTime()
        tx.insert(setupState)
          .values({ id: 1, draft, updatedAt })
          .onConflictDoUpdate({ target: setupState.id, set: { draft, updatedAt } })
          .run()
      })
    },

    /** Everything in one transaction: the boutique is configured, or untouched. */
    async complete(input: ParsedInputOf<'setup.complete'>): Promise<{ recoveryCode: string }> {
      const recoveryCode = newRecoveryCode()
      const [passwordHash, recoveryCodeHash] = await Promise.all([
        hashSecret(input.admin.password, passwordCost),
        hashSecret(normalizeRecoveryCode(recoveryCode), passwordCost)
      ])
      const at = now().getTime()

      db.write((tx) => {
        assertPending(tx)
        assertLogoExists(tx, input.boutique.logoId)
        tx.insert(businessSettings)
          .values({ id: 1, ...input.boutique, ...input.preferences, updatedAt: at })
          .run()

        let adminRoleId = 0
        for (const role of DEFAULT_ROLES) {
          const { id } = tx
            .insert(roles)
            .values({
              name: role.name, nameKey: nameKey(role.name), description: role.description,
              isSystem: true, grantsAll: role.grantsAll, createdAt: at, updatedAt: at
            })
            .returning({ id: roles.id })
            .get()
          if (role.grantsAll) adminRoleId = id
          for (const permission of role.permissions) {
            tx.insert(rolePermissions).values({ roleId: id, permission }).run()
          }
        }

        const owner = tx
          .insert(users)
          .values({
            fullName: input.admin.fullName, username: input.admin.username, passwordHash, recoveryCodeHash,
            roleId: adminRoleId, isOwner: true, isActive: true, mustChangePassword: false,
            createdAt: at, updatedAt: at
          })
          .returning({ id: users.id, fullName: users.fullName })
          .get()

        tx.insert(setupState)
          .values({ id: 1, draft: null, updatedAt: at, completedAt: at })
          .onConflictDoUpdate({ target: setupState.id, set: { draft: null, updatedAt: at, completedAt: at } })
          .run()
        recordAudit(tx, {
          at: now(), actor: owner, action: 'setup.completed', after: { boutique: input.boutique.name }
        })
      })
      writeMarker(paths, now())
      return { recoveryCode }
    }
  }
}
