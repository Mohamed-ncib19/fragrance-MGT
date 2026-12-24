import { sql } from 'drizzle-orm'
import {
  check, index, integer, primaryKey, sqliteTable, text, uniqueIndex
} from 'drizzle-orm/sqlite-core'
import type { DateFormat } from '@shared/dates'
import type { CurrencyCode } from '@shared/money'
import type { PermissionKey } from '@shared/permissions'
import type { SetupDraft } from '@shared/schemas'

/** Conventions (units, suffixes, ledgers) are described in DATABASE.md. */

const id = () => integer('id').primaryKey({ autoIncrement: true })
const bool = (name: string) => integer(name, { mode: 'boolean' })

export const setupState = sqliteTable(
  'setup_state',
  {
    id: integer('id').primaryKey(),
    draft: text('draft', { mode: 'json' }).$type<SetupDraft>(),
    updatedAt: integer('updated_at'),
    completedAt: integer('completed_at')
  },
  (t) => [check('setup_state_single_row', sql`${t.id} = 1`)]
)

export const attachments = sqliteTable(
  'attachments',
  {
    id: id(),
    sha256: text('sha256').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    createdAt: integer('created_at').notNull()
  },
  (t) => [uniqueIndex('attachments_sha256_key').on(t.sha256)]
)

export const businessSettings = sqliteTable(
  'business_settings',
  {
    id: integer('id').primaryKey(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    email: text('email').notNull(),
    taxId: text('tax_id').notNull(),
    currency: text('currency').$type<CurrencyCode>().notNull(),
    language: text('language').$type<'fr'>().notNull(),
    logoId: integer('logo_id').references(() => attachments.id, { onDelete: 'restrict' }),
    dateFormat: text('date_format').$type<DateFormat>().notNull(),
    receiptWidth: text('receipt_width').$type<'80mm' | '58mm' | 'A4'>().notNull(),
    receiptHeader: text('receipt_header').notNull(),
    receiptFooter: text('receipt_footer').notNull(),
    autoBackup: text('auto_backup').$type<'off' | 'daily' | 'weekly'>().notNull(),
    lowStockDefault: integer('low_stock_default').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (t) => [
    check('business_settings_single_row', sql`${t.id} = 1`),
    check('business_settings_auto_backup', sql`${t.autoBackup} in ('off', 'daily', 'weekly')`),
    check('business_settings_low_stock', sql`${t.lowStockDefault} >= 0`)
  ]
)

export const roles = sqliteTable(
  'roles',
  {
    id: id(),
    name: text('name').notNull(),
    /** Lower-cased, accent-free name: blocks near-duplicates. */
    nameKey: text('name_key').notNull(),
    description: text('description').notNull(),
    isSystem: bool('is_system').notNull(),
    /** Administrator: also receives permissions added by future versions. */
    grantsAll: bool('grants_all').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (t) => [uniqueIndex('roles_name_key').on(t.nameKey)]
)

export const rolePermissions = sqliteTable(
  'role_permissions',
  {
    roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    permission: text('permission').$type<PermissionKey>().notNull()
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permission] })]
)

export const users = sqliteTable(
  'users',
  {
    id: id(),
    fullName: text('full_name').notNull(),
    /** Stored trimmed and lower-cased. */
    username: text('username').notNull(),
    passwordHash: text('password_hash').notNull(),
    roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'restrict' }),
    isOwner: bool('is_owner').notNull(),
    isActive: bool('is_active').notNull(),
    mustChangePassword: bool('must_change_password').notNull(),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: integer('locked_until'),
    recoveryCodeHash: text('recovery_code_hash'),
    lastLoginAt: integer('last_login_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (t) => [
    uniqueIndex('users_username_key').on(t.username),
    uniqueIndex('users_single_owner').on(t.isOwner).where(sql`is_owner = 1`),
    index('users_role_idx').on(t.roleId),
    check('users_owner_active', sql`${t.isOwner} = 0 or ${t.isActive} = 1`)
  ]
)

export const userPermissions = sqliteTable(
  'user_permissions',
  {
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    permission: text('permission').$type<PermissionKey>().notNull(),
    effect: text('effect').$type<'allow' | 'deny'>().notNull()
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.permission] }),
    check('user_permissions_effect', sql`${t.effect} in ('allow', 'deny')`)
  ]
)

/** Append-only: triggers in the migrations refuse UPDATE and DELETE. */
export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: id(),
    at: integer('at').notNull(),
    action: text('action').notNull(),
    actorId: integer('actor_id').references(() => users.id, { onDelete: 'restrict' }),
    /** Name at the time, so renaming an account does not alter history. */
    actorName: text('actor_name').notNull(),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    entityLabel: text('entity_label'),
    before: text('before', { mode: 'json' }).$type<unknown>(),
    after: text('after', { mode: 'json' }).$type<unknown>()
  },
  (t) => [
    index('audit_logs_at_idx').on(t.at),
    index('audit_logs_actor_idx').on(t.actorId, t.id),
    index('audit_logs_entity_idx').on(t.entityType, t.entityId)
  ]
)
