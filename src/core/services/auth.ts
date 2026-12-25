import { and, eq, isNull } from 'drizzle-orm'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { AppError } from '@shared/result'
import { users } from '../db/schema'
import { loadActor, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { hashSecret, newRecoveryCode, normalizeRecoveryCode, verifySecret } from './password'

const FREE_ATTEMPTS = 5
const FIRST_LOCK_MS = 30_000
const MAX_LOCK_MS = 15 * 60_000

/** 5th failure: 30 s, then 1 min, 2 min… up to 15 min. */
export function lockDuration(failures: number): number {
  if (failures < FREE_ATTEMPTS) return 0
  return Math.min(FIRST_LOCK_MS * 2 ** (failures - FREE_ATTEMPTS), MAX_LOCK_MS)
}

const wrongLogin = (): AppError =>
  new AppError('UNAUTHENTICATED', "Nom d'utilisateur ou mot de passe incorrect.")

const lockedError = (until: number, now: Date): AppError => {
  const seconds = Math.ceil((until - now.getTime()) / 1000)
  const wait = seconds < 60 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`
  return new AppError('LOCKED', `Trop de tentatives. Réessayez dans ${wait}.`)
}

type UserRow = typeof users.$inferSelect

export function authService({ db, now, passwordCost }: ServiceContext) {
  // Checked when the name is unknown, so both failures take the same time.
  let decoy: Promise<string> | null = null

  const findByUsername = (username: string): UserRow | undefined =>
    db.orm.select().from(users).where(eq(users.username, username)).get()

  const findById = (id: number): UserRow => {
    const user = db.orm.select().from(users).where(eq(users.id, id)).get()
    if (!user) throw new AppError('NOT_FOUND', 'Compte introuvable.')
    return user
  }

  const registerFailure = (user: UserRow, action: string): void => {
    db.write((tx) => {
      const current = tx.select({ n: users.failedLogins }).from(users).where(eq(users.id, user.id)).get()
      const failures = (current?.n ?? 0) + 1
      const pause = lockDuration(failures)
      tx.update(users)
        .set({ failedLogins: failures, lockedUntil: pause ? now().getTime() + pause : null })
        .where(eq(users.id, user.id))
        .run()
      recordAudit(tx, {
        at: now(),
        actor: null,
        actorName: user.username,
        action,
        entity: { type: 'user', id: user.id, label: user.fullName },
        after: { tentatives: failures }
      })
    })
  }

  let queue: Promise<unknown> = Promise.resolve()

  /**
   * Verifies a secret with the lock and failure counter applied. Used by every
   * place that accepts a password, so none of them can be used to guess freely.
   * One at a time: attempts sent together must not all pass the lock check
   * before the first failure is counted.
   */
  const checkSecret = (user: UserRow, secret: string, hash: string, failure: string): Promise<boolean> => {
    const attempt = async (): Promise<boolean> => {
      const { lockedUntil } = findById(user.id)
      if (lockedUntil && lockedUntil > now().getTime()) throw lockedError(lockedUntil, now())
      if (await verifySecret(secret, hash)) return true
      registerFailure(user, failure)
      return false
    }
    const result = queue.then(attempt)
    queue = result.catch(() => undefined)
    return result
  }

  return {
    async login({ username, password }: ParsedInputOf<'auth.login'>): Promise<Actor> {
      const user = findByUsername(username)
      if (!user) {
        decoy ??= hashSecret('decoy', passwordCost)
        await verifySecret(password, await decoy)
        db.write((tx) =>
          recordAudit(tx, { at: now(), actor: null, actorName: 'Compte inconnu', action: 'auth.login_failed' })
        )
        throw wrongLogin()
      }
      if (!(await checkSecret(user, password, user.passwordHash, 'auth.login_failed'))) throw wrongLogin()

      return db.write((tx) => {
        const actor = loadActor(tx, user.id)
        // Told only to someone who knows the password.
        if (!actor) throw new AppError('FORBIDDEN', 'Ce compte est désactivé. Adressez-vous à un administrateur.')
        tx.update(users)
          .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: now().getTime() })
          .where(eq(users.id, user.id))
          .run()
        recordAudit(tx, { at: now(), actor, action: 'auth.logged_in' })
        return actor
      })
    },

    /** Kept with the account: the guide comes back neither after an update nor on another computer. */
    markGuideSeen(actor: Actor): Actor {
      return db.write((tx) => {
        tx.update(users).set({ guideSeenAt: now().getTime() }).where(and(eq(users.id, actor.id), isNull(users.guideSeenAt))).run()
        return { ...actor, guideSeen: true }
      })
    },

    logout(actor: Actor): void {
      db.write((tx) => recordAudit(tx, { at: now(), actor, action: 'auth.logged_out' }))
    },

    async changePassword(actor: Actor, input: ParsedInputOf<'auth.changePassword'>): Promise<Actor> {
      const user = findById(actor.id)
      if (!(await checkSecret(user, input.currentPassword, user.passwordHash, 'auth.password_check_failed'))) {
        throw new AppError('VALIDATION', 'Le mot de passe actuel est incorrect.', {
          currentPassword: 'Mot de passe incorrect'
        })
      }
      if (input.newPassword === input.currentPassword) {
        throw new AppError('VALIDATION', "Choisissez un mot de passe différent de l'actuel.", {
          newPassword: "Doit être différent de l'actuel"
        })
      }
      const passwordHash = await hashSecret(input.newPassword, passwordCost)
      return db.write((tx) => {
        tx.update(users)
          .set({
            passwordHash, mustChangePassword: false, failedLogins: 0, lockedUntil: null,
            updatedAt: now().getTime()
          })
          .where(eq(users.id, user.id))
          .run()
        recordAudit(tx, { at: now(), actor, action: 'auth.password_changed' })
        const updated = loadActor(tx, user.id)
        if (!updated) throw new AppError('UNAUTHENTICATED', 'Votre session a pris fin. Reconnectez-vous.')
        return updated
      })
    },

    /** The owner's way back in without any online service. The code is used once. */
    async recoverOwner(input: ParsedInputOf<'auth.recoverOwner'>): Promise<{ recoveryCode: string }> {
      const refused = new AppError('UNAUTHENTICATED', "Nom d'utilisateur ou code de secours incorrect.")
      const user = findByUsername(input.username)
      if (!user?.isOwner || !user.recoveryCodeHash) {
        decoy ??= hashSecret('decoy', passwordCost)
        await verifySecret(input.recoveryCode, await decoy)
        throw refused
      }
      const code = normalizeRecoveryCode(input.recoveryCode)
      if (!(await checkSecret(user, code, user.recoveryCodeHash, 'auth.recovery_failed'))) throw refused

      const recoveryCode = newRecoveryCode()
      const [passwordHash, recoveryCodeHash] = await Promise.all([
        hashSecret(input.newPassword, passwordCost),
        hashSecret(normalizeRecoveryCode(recoveryCode), passwordCost)
      ])
      db.write((tx) => {
        tx.update(users)
          .set({
            passwordHash, recoveryCodeHash, mustChangePassword: false, failedLogins: 0,
            lockedUntil: null, updatedAt: now().getTime()
          })
          .where(eq(users.id, user.id))
          .run()
        recordAudit(tx, { at: now(), actor: user, action: 'auth.owner_recovered' })
      })
      return { recoveryCode }
    },

    /** Asked again before what cannot be undone by a click. */
    async confirmPassword(actor: Actor, password: string): Promise<void> {
      const user = findById(actor.id)
      if (!(await checkSecret(user, password, user.passwordHash, 'auth.password_check_failed'))) {
        throw new AppError('VALIDATION', 'Mot de passe incorrect.', { password: 'Mot de passe incorrect' })
      }
    },

    async renewRecoveryCode(actor: Actor, password: string): Promise<{ recoveryCode: string }> {
      if (!actor.isOwner) {
        throw new AppError('FORBIDDEN', 'Seul le propriétaire possède un code de secours.')
      }
      await this.confirmPassword(actor, password)
      const recoveryCode = newRecoveryCode()
      const recoveryCodeHash = await hashSecret(normalizeRecoveryCode(recoveryCode), passwordCost)
      db.write((tx) => {
        tx.update(users)
          .set({ recoveryCodeHash, failedLogins: 0, updatedAt: now().getTime() })
          .where(eq(users.id, actor.id))
          .run()
        recordAudit(tx, { at: now(), actor, action: 'auth.recovery_code_renewed' })
      })
      return { recoveryCode }
    }
  }
}
