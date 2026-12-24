import type { PermissionKey } from './permissions'
import type { PermissionOverride, Settings, SetupDraft } from './schemas'

export type StartupStatus =
  | 'fresh'
  | 'setup_in_progress'
  | 'ready'
  | 'database_missing'
  | 'database_corrupt'
  | 'database_too_new'
  | 'migration_failed'

export interface AppState {
  status: StartupStatus
  version: string
  /** Folder holding the data, shown on recovery screens. */
  dataFolder: string
  boutique: { name: string; logo: string | null } | null
  draft: (SetupDraft & { logo: string | null }) | null
}

export interface SessionUser {
  id: number
  fullName: string
  username: string
  roleName: string
  isOwner: boolean
  mustChangePassword: boolean
  permissions: PermissionKey[]
}

export interface UserSummary {
  id: number
  fullName: string
  username: string
  roleId: number
  roleName: string
  isOwner: boolean
  isActive: boolean
  mustChangePassword: boolean
  isLocked: boolean
  lastLoginAt: number | null
  createdAt: number
  overrides: PermissionOverride[]
  permissions: PermissionKey[]
  /** False when the signed-in user has fewer rights than this account. */
  canEdit: boolean
}

export interface RoleSummary {
  id: number
  name: string
  description: string
  isSystem: boolean
  grantsAll: boolean
  permissions: PermissionKey[]
  userCount: number
  canEdit: boolean
}

export interface AuditEntry {
  id: number
  at: number
  action: string
  actorId: number | null
  actorName: string
  entityType: string | null
  entityId: number | null
  entityLabel: string | null
  before: unknown
  after: unknown
}

export interface AuditPage {
  entries: AuditEntry[]
  /** Pass as `beforeId` to read the next page; null at the end. */
  nextBeforeId: number | null
}

export interface LogoFile {
  id: number
  dataUrl: string
}

export interface AppInfo {
  name: string
  version: string
  dataFolder: string
  schemaVersion: number
}

export type SettingsView = Settings & { logo: string | null }
