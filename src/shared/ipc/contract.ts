import { z } from 'zod'
import type { PermissionKey } from '../permissions'
import type { Result } from '../result'
import * as s from '../schemas'
import type {
  AppInfo, AppState, AuditPage, LogoFile, RoleSummary, SessionUser, SettingsView, UserSummary
} from '../types'

/**
 * Every operation the window may ask for. Nothing outside this list exists.
 *
 * - `access`: "public", "authenticated", or the permission required.
 * - `when`: the application state in which it is allowed.
 */
export type Access = 'public' | 'authenticated' | PermissionKey
export type Phase = 'any' | 'recovery' | 'setup' | 'ready'

export interface Operation<I extends z.ZodType = z.ZodType, O = unknown> {
  access: Access
  when: Phase
  input: I
  /** Type only, never read at runtime. */
  readonly output?: O
}

const nothing = z.undefined()

const op =
  <O>() =>
  <I extends z.ZodType>(access: Access, input: I, when: Phase = 'ready'): Operation<I, O> => ({
    access,
    input,
    when
  })

export const contract = {
  'app.state': op<AppState>()('public', nothing, 'any'),
  'app.info': op<AppInfo>()('authenticated', nothing),
  'app.openDataFolder': op<void>()('settings.manage', nothing),

  'recovery.retry': op<AppState>()('public', nothing, 'recovery'),
  'recovery.openDataFolder': op<void>()('public', nothing, 'recovery'),
  'recovery.startFresh': op<AppState>()(
    'public',
    z.object({ confirmation: z.literal('NOUVELLE BASE') }),
    'recovery'
  ),

  'setup.saveDraft': op<void>()('public', s.setupDraftSchema, 'setup'),
  'setup.pickLogo': op<LogoFile | null>()('public', nothing, 'setup'),
  'setup.complete': op<{ recoveryCode: string }>()('public', s.setupSchema, 'setup'),

  'auth.me': op<SessionUser | null>()('public', nothing),
  'auth.login': op<SessionUser>()('public', s.loginSchema),
  'auth.logout': op<void>()('public', nothing),
  'auth.changePassword': op<SessionUser>()('authenticated', s.changePasswordSchema),
  'auth.recoverOwner': op<{ recoveryCode: string }>()('public', s.recoverOwnerSchema),
  'auth.renewRecoveryCode': op<{ recoveryCode: string }>()(
    'authenticated',
    z.object({ password: z.string().min(1, 'Saisissez votre mot de passe').max(128) })
  ),

  'users.list': op<UserSummary[]>()('users.manage', nothing),
  'users.create': op<UserSummary>()('users.manage', s.createUserSchema),
  'users.update': op<UserSummary>()('users.manage', s.updateUserSchema),
  'users.setActive': op<UserSummary>()('users.manage', s.idSchema.extend({ isActive: z.boolean() })),
  'users.resetPassword': op<UserSummary>()('users.manage', s.idSchema.extend({ password: s.newPassword })),

  'roles.list': op<RoleSummary[]>()('users.manage', nothing),
  'roles.create': op<RoleSummary>()('users.manage', s.roleInputSchema),
  'roles.update': op<RoleSummary>()('users.manage', s.roleInputSchema.extend({ id: z.number().int().positive() })),
  'roles.remove': op<void>()('users.manage', s.idSchema),

  'settings.get': op<SettingsView>()('authenticated', nothing),
  'settings.update': op<SettingsView>()('settings.manage', s.settingsSchema),
  'settings.pickLogo': op<LogoFile | null>()('settings.manage', nothing),

  'audit.list': op<AuditPage>()('audit.view', s.auditQuerySchema)
} as const

export type Contract = typeof contract
export type Channel = keyof Contract

export type InputOf<C extends Channel> = z.input<Contract[C]['input']>
export type ParsedInputOf<C extends Channel> = z.output<Contract[C]['input']>
export type OutputOf<C extends Channel> = Contract[C] extends Operation<z.ZodType, infer O> ? O : never

type Domain = Channel extends `${infer D}.${string}` ? D : never
type ActionOf<D extends string> = Extract<Channel, `${D}.${string}`> extends `${D}.${infer A}` ? A : never
type Call<C extends Channel> = undefined extends InputOf<C>
  ? () => Promise<Result<OutputOf<C>>>
  : (input: InputOf<C>) => Promise<Result<OutputOf<C>>>

/** What the preload script exposes as `window.misk`. */
export type MiskApi = {
  [D in Domain]: { [A in ActionOf<D>]: `${D}.${A}` extends Channel ? Call<`${D}.${A}`> : never }
}
