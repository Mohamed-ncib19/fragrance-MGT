import { eq } from 'drizzle-orm'
import { FEATURE_LABELS, featureOf, featuresOn, type FeatureKey } from '@shared/features'
import { PERMISSION_KEYS, type PermissionKey } from '@shared/permissions'
import { AppError } from '@shared/result'
import type { SessionUser } from '@shared/types'
import type { Queryable } from '../db/connection'
import { businessSettings, rolePermissions, roles, userPermissions, users } from '../db/schema'

/** The person performing an operation, with rights freshly read from the database. */
export interface Actor {
  id: number
  fullName: string
  username: string
  roleId: number
  roleName: string
  isOwner: boolean
  mustChangePassword: boolean
  guideSeen: boolean
  /** As granted, whether or not the boutique uses the feature they belong to. */
  permissions: ReadonlySet<PermissionKey>
  features: ReadonlySet<FeatureKey>
}

export function permissionsOfRole(q: Queryable, roleId: number): Set<PermissionKey> {
  const role = q.select({ grantsAll: roles.grantsAll }).from(roles).where(eq(roles.id, roleId)).get()
  if (role?.grantsAll) return new Set(PERMISSION_KEYS)
  const rows = q
    .select({ permission: rolePermissions.permission })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, roleId))
    .all()
  return new Set(rows.map((r) => r.permission))
}

/** Role permissions + allowed − denied. The owner always has everything. */
export function effectivePermissions(
  q: Queryable,
  user: { id: number; roleId: number; isOwner: boolean }
): Set<PermissionKey> {
  if (user.isOwner) return new Set(PERMISSION_KEYS)
  const result = permissionsOfRole(q, user.roleId)
  const exceptions = q.select().from(userPermissions).where(eq(userPermissions.userId, user.id)).all()
  for (const { permission, effect } of exceptions) {
    if (effect === 'allow') result.add(permission)
    else result.delete(permission)
  }
  return result
}

/** Null when the account no longer exists or has been deactivated. */
export function loadActor(q: Queryable, userId: number): Actor | null {
  const row = q
    .select({ user: users, roleName: roles.name })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(eq(users.id, userId))
    .get()
  if (!row || !row.user.isActive) return null
  const { id, fullName, username, roleId, isOwner, mustChangePassword } = row.user
  return {
    id, fullName, username, roleId, isOwner, mustChangePassword,
    roleName: row.roleName,
    guideSeen: row.user.guideSeenAt !== null,
    permissions: effectivePermissions(q, row.user),
    features: readFeatures(q)
  }
}

export const readFeatures = (q: Queryable): Set<FeatureKey> =>
  featuresOn(q.select({ disabled: businessSettings.disabledFeatures }).from(businessSettings).get()?.disabled ?? [])

/** Has the right, to something the boutique uses. */
export function may(actor: Actor, permission: PermissionKey): boolean {
  const feature = featureOf(permission)
  return actor.permissions.has(permission) && (feature === undefined || actor.features.has(feature))
}

export function requireFeature(actor: Actor, feature: FeatureKey): void {
  if (!actor.features.has(feature)) throw new AppError('INVALID_STATE', `« ${FEATURE_LABELS[feature]} » est désactivé dans les réglages.`)
}

export function requirePermission(actor: Actor, permission: PermissionKey): void {
  if (!actor.permissions.has(permission)) {
    throw new AppError('FORBIDDEN', "Vous n'avez pas l'autorisation d'effectuer cette action.")
  }
  const feature = featureOf(permission)
  if (feature) requireFeature(actor, feature)
}

export const toSessionUser = (actor: Actor): SessionUser => ({
  id: actor.id,
  fullName: actor.fullName,
  username: actor.username,
  roleName: actor.roleName,
  isOwner: actor.isOwner,
  mustChangePassword: actor.mustChangePassword,
  guideSeen: actor.guideSeen,
  permissions: [...actor.permissions],
  features: [...actor.features]
})
