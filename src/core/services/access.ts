import { and, eq, ne, sql } from 'drizzle-orm'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { PERMISSION_KEYS, type PermissionKey } from '@shared/permissions'
import { AppError } from '@shared/result'
import type { PermissionOverride } from '@shared/schemas'
import { nameKey } from '@shared/text'
import type { RoleSummary, UserSummary } from '@shared/types'
import type { Queryable, Tx } from '../db/connection'
import { rolePermissions, roles, userPermissions, users } from '../db/schema'
import { effectivePermissions, permissionsOfRole, requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { hashSecret } from './password'

/**
 * Users and roles. One rule runs through the file: nobody can hand out, or take
 * control of, rights they do not have themselves.
 */

const covers = (actor: Actor, permissions: Iterable<PermissionKey>): boolean =>
  actor.isOwner || [...permissions].every((p) => actor.permissions.has(p))

const refuseEscalation = (): never => {
  throw new AppError('FORBIDDEN', 'Vous ne pouvez pas accorder ou modifier des droits que vous ne possédez pas.')
}

const sorted = (permissions: Iterable<PermissionKey>): PermissionKey[] => {
  const set = new Set(permissions)
  return PERMISSION_KEYS.filter((key) => set.has(key))
}

export function accessService({ db, now, passwordCost }: ServiceContext) {
  // ---------------------------------------------------------------- reading

  const readUsers = (q: Queryable, actor: Actor, id?: number): UserSummary[] =>
    q
      .select({ user: users, roleName: roles.name })
      .from(users)
      .innerJoin(roles, eq(roles.id, users.roleId))
      .where(id === undefined ? undefined : eq(users.id, id))
      .orderBy(sql`${users.isOwner} desc`, sql`${users.isActive} desc`, users.fullName)
      .all()
      .map(({ user, roleName }) => {
        const permissions = effectivePermissions(q, user)
        return {
          id: user.id,
          fullName: user.fullName,
          username: user.username,
          roleId: user.roleId,
          roleName,
          isOwner: user.isOwner,
          isActive: user.isActive,
          mustChangePassword: user.mustChangePassword,
          isLocked: (user.lockedUntil ?? 0) > now().getTime(),
          lastLoginAt: user.lastLoginAt,
          createdAt: user.createdAt,
          overrides: q
            .select({ permission: userPermissions.permission, effect: userPermissions.effect })
            .from(userPermissions)
            .where(eq(userPermissions.userId, user.id))
            .all(),
          permissions: sorted(permissions),
          canEdit: actor.isOwner || (!user.isOwner && covers(actor, permissions))
        }
      })

  const readUser = (q: Queryable, actor: Actor, id: number): UserSummary => {
    const [user] = readUsers(q, actor, id)
    if (!user) throw new AppError('NOT_FOUND', 'Utilisateur introuvable.')
    return user
  }

  const readRoles = (q: Queryable, actor: Actor, id?: number): RoleSummary[] =>
    q
      .select()
      .from(roles)
      .where(id === undefined ? undefined : eq(roles.id, id))
      .orderBy(roles.id)
      .all()
      .map((role) => {
        const permissions = permissionsOfRole(q, role.id)
        return {
          id: role.id,
          name: role.name,
          description: role.description,
          isSystem: role.isSystem,
          grantsAll: role.grantsAll,
          permissions: sorted(permissions),
          userCount: q.select({ n: sql<number>`count(*)` }).from(users).where(eq(users.roleId, role.id)).get()?.n ?? 0,
          canEdit: !role.grantsAll && covers(actor, permissions)
        }
      })

  const readRole = (q: Queryable, actor: Actor, id: number): RoleSummary => {
    const [role] = readRoles(q, actor, id)
    if (!role) throw new AppError('NOT_FOUND', 'Rôle introuvable.')
    return role
  }

  // ----------------------------------------------------------------- guards

  const assertUsernameFree = (tx: Tx, username: string, exceptId = 0): void => {
    const taken = tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.username, username), ne(users.id, exceptId)))
      .get()
    if (taken) {
      throw new AppError('CONFLICT', "Ce nom d'utilisateur est déjà pris.", { username: 'Déjà utilisé' })
    }
  }

  const assertRoleNameFree = (tx: Tx, name: string, exceptId = 0): void => {
    const taken = tx
      .select({ name: roles.name })
      .from(roles)
      .where(and(eq(roles.nameKey, nameKey(name)), ne(roles.id, exceptId)))
      .get()
    if (taken) throw new AppError('CONFLICT', `Le rôle « ${taken.name} » existe déjà.`, { name: 'Déjà utilisé' })
  }

  const editableUser = (tx: Tx, actor: Actor, id: number): UserSummary => {
    const target = readUser(tx, actor, id)
    if (!target.canEdit) refuseEscalation()
    return target
  }

  /** Rights the account would end up with, checked against the actor's own. */
  const assertAssignable = (tx: Tx, actor: Actor, roleId: number, overrides: PermissionOverride[]): void => {
    if (!tx.select({ id: roles.id }).from(roles).where(eq(roles.id, roleId)).get()) {
      throw new AppError('NOT_FOUND', "Ce rôle n'existe plus.", { roleId: 'Choisissez un autre rôle' })
    }
    // Checked on the whole role, not on role minus "deny": lifting the exception
    // later must not reveal rights the actor never had.
    const granted = permissionsOfRole(tx, roleId)
    for (const { permission, effect } of overrides) if (effect === 'allow') granted.add(permission)
    if (!covers(actor, granted)) refuseEscalation()
  }

  const saveOverrides = (tx: Tx, userId: number, overrides: PermissionOverride[]): void => {
    tx.delete(userPermissions).where(eq(userPermissions.userId, userId)).run()
    const unique = new Map(overrides.map((o) => [o.permission, o.effect]))
    for (const [permission, effect] of unique) {
      tx.insert(userPermissions).values({ userId, permission, effect }).run()
    }
  }

  const trace = (user: UserSummary) => ({
    nom: user.fullName,
    identifiant: user.username,
    role: user.roleName,
    actif: user.isActive,
    exceptions: user.overrides
  })

  // ------------------------------------------------------------- operations

  return {
    listUsers(actor: Actor): UserSummary[] {
      requirePermission(actor, 'users.manage')
      return readUsers(db.orm, actor)
    },

    async createUser(actor: Actor, input: ParsedInputOf<'users.create'>): Promise<UserSummary> {
      requirePermission(actor, 'users.manage')
      const passwordHash = await hashSecret(input.password, passwordCost)
      return db.write((tx) => {
        assertUsernameFree(tx, input.username)
        assertAssignable(tx, actor, input.roleId, input.overrides)
        const at = now().getTime()
        const { id } = tx
          .insert(users)
          .values({
            fullName: input.fullName, username: input.username, passwordHash, roleId: input.roleId,
            isOwner: false, isActive: true, mustChangePassword: true, createdAt: at, updatedAt: at
          })
          .returning({ id: users.id })
          .get()
        saveOverrides(tx, id, input.overrides)
        const created = readUser(tx, actor, id)
        recordAudit(tx, {
          at: now(), actor, action: 'user.created',
          entity: { type: 'user', id, label: created.fullName }, after: trace(created)
        })
        return created
      })
    },

    updateUser(actor: Actor, input: ParsedInputOf<'users.update'>): UserSummary {
      requirePermission(actor, 'users.manage')
      return db.write((tx) => {
        const before = editableUser(tx, actor, input.id)
        assertUsernameFree(tx, input.username, input.id)

        const key = (list: PermissionOverride[]): string =>
          list.map((o) => `${o.permission}:${o.effect}`).sort().join()
        const rightsChange = before.roleId !== input.roleId || key(before.overrides) !== key(input.overrides)
        if (rightsChange) {
          if (before.isOwner) {
            throw new AppError('INVALID_STATE', 'Le propriétaire garde toujours tous les droits.')
          }
          if (before.id === actor.id) {
            throw new AppError('INVALID_STATE', 'Vous ne pouvez pas modifier vos propres droits.')
          }
          assertAssignable(tx, actor, input.roleId, input.overrides)
          saveOverrides(tx, input.id, input.overrides)
        }
        tx.update(users)
          .set({
            fullName: input.fullName, username: input.username, roleId: input.roleId,
            updatedAt: now().getTime()
          })
          .where(eq(users.id, input.id))
          .run()
        const after = readUser(tx, actor, input.id)
        recordAudit(tx, {
          at: now(), actor, action: rightsChange ? 'user.rights_changed' : 'user.updated',
          entity: { type: 'user', id: after.id, label: after.fullName },
          before: trace(before), after: trace(after)
        })
        return after
      })
    },

    setUserActive(actor: Actor, input: ParsedInputOf<'users.setActive'>): UserSummary {
      requirePermission(actor, 'users.manage')
      return db.write((tx) => {
        const target = editableUser(tx, actor, input.id)
        if (target.isOwner) throw new AppError('INVALID_STATE', 'Le compte propriétaire ne peut pas être désactivé.')
        if (target.id === actor.id) {
          throw new AppError('INVALID_STATE', 'Vous ne pouvez pas désactiver votre propre compte.')
        }
        if (target.isActive === input.isActive) return target
        tx.update(users)
          .set({ isActive: input.isActive, failedLogins: 0, lockedUntil: null, updatedAt: now().getTime() })
          .where(eq(users.id, input.id))
          .run()
        recordAudit(tx, {
          at: now(), actor, action: input.isActive ? 'user.activated' : 'user.deactivated',
          entity: { type: 'user', id: target.id, label: target.fullName }
        })
        return readUser(tx, actor, input.id)
      })
    },

    async resetPassword(actor: Actor, input: ParsedInputOf<'users.resetPassword'>): Promise<UserSummary> {
      requirePermission(actor, 'users.manage')
      if (input.id === actor.id) {
        throw new AppError('INVALID_STATE', 'Pour votre propre compte, utilisez « Changer mon mot de passe ».')
      }
      const passwordHash = await hashSecret(input.password, passwordCost)
      return db.write((tx) => {
        const target = editableUser(tx, actor, input.id)
        tx.update(users)
          .set({
            passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null,
            updatedAt: now().getTime()
          })
          .where(eq(users.id, input.id))
          .run()
        recordAudit(tx, {
          at: now(), actor, action: 'user.password_reset',
          entity: { type: 'user', id: target.id, label: target.fullName }
        })
        return readUser(tx, actor, input.id)
      })
    },

    listRoles(actor: Actor): RoleSummary[] {
      requirePermission(actor, 'users.manage')
      return readRoles(db.orm, actor)
    },

    createRole(actor: Actor, input: ParsedInputOf<'roles.create'>): RoleSummary {
      requirePermission(actor, 'users.manage')
      return db.write((tx) => {
        assertRoleNameFree(tx, input.name)
        if (!covers(actor, input.permissions)) refuseEscalation()
        const at = now().getTime()
        const { id } = tx
          .insert(roles)
          .values({
            name: input.name, nameKey: nameKey(input.name), description: input.description,
            isSystem: false, grantsAll: false, createdAt: at, updatedAt: at
          })
          .returning({ id: roles.id })
          .get()
        for (const permission of new Set(input.permissions)) {
          tx.insert(rolePermissions).values({ roleId: id, permission }).run()
        }
        const created = readRole(tx, actor, id)
        recordAudit(tx, {
          at: now(), actor, action: 'role.created', entity: { type: 'role', id, label: created.name },
          after: { nom: created.name, permissions: created.permissions }
        })
        return created
      })
    },

    updateRole(actor: Actor, input: ParsedInputOf<'roles.update'>): RoleSummary {
      requirePermission(actor, 'users.manage')
      return db.write((tx) => {
        const before = readRole(tx, actor, input.id)
        if (before.grantsAll) {
          throw new AppError('INVALID_STATE', 'Le rôle Administrateur a toujours tous les droits.')
        }
        if (!actor.isOwner && actor.roleId === input.id) {
          throw new AppError('INVALID_STATE', 'Vous ne pouvez pas modifier votre propre rôle.')
        }
        if (!before.canEdit || !covers(actor, input.permissions)) refuseEscalation()
        assertRoleNameFree(tx, input.name, input.id)
        tx.update(roles)
          .set({
            name: input.name, nameKey: nameKey(input.name), description: input.description,
            updatedAt: now().getTime()
          })
          .where(eq(roles.id, input.id))
          .run()
        tx.delete(rolePermissions).where(eq(rolePermissions.roleId, input.id)).run()
        for (const permission of new Set(input.permissions)) {
          tx.insert(rolePermissions).values({ roleId: input.id, permission }).run()
        }
        const after = readRole(tx, actor, input.id)
        recordAudit(tx, {
          at: now(), actor, action: 'role.updated', entity: { type: 'role', id: after.id, label: after.name },
          before: { nom: before.name, permissions: before.permissions },
          after: { nom: after.name, permissions: after.permissions }
        })
        return after
      })
    },

    removeRole(actor: Actor, id: number): void {
      requirePermission(actor, 'users.manage')
      db.write((tx) => {
        const role = readRole(tx, actor, id)
        if (role.isSystem) throw new AppError('INVALID_STATE', 'Ce rôle fait partie de l’application et ne peut pas être supprimé.')
        if (role.userCount > 0) {
          throw new AppError('CONFLICT', `${role.userCount} utilisateur(s) ont ce rôle. Attribuez-leur un autre rôle d'abord.`)
        }
        if (!role.canEdit) refuseEscalation()
        tx.delete(roles).where(eq(roles.id, id)).run()
        recordAudit(tx, {
          at: now(), actor, action: 'role.removed', entity: { type: 'role', id, label: role.name },
          before: { nom: role.name, permissions: role.permissions }
        })
      })
    }
  }
}
