import { z } from 'zod'
import type { PermissionKey } from '../permissions'
import type { FileChannel } from './channels'
import type { Result } from '../result'
import * as s from '../schemas'
import type {
  AppInfo, AppState, AuditPage, BackupPreview, BackupState, BottleSize, CashSessionPage, CashState, Catalog, CustomerDetail, CustomerSummary, Dashboard,
  ExpenseList, ExportedFile, FinanceSummary, JournalPage, ListedRule, LogoFile, LoyaltyChoices, LoyaltyMember, LoyaltyRule, MovementPage, ProductSummary, Quote,
  Report, RoleSummary, SaleDetail, SalePage, SessionUser, SettingsView, StockItem, Supplier, UpdateState, UserSummary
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
  'recovery.pickBackup': op<BackupPreview | null>()('public', nothing, 'recovery'),
  'recovery.restore': op<AppState>()('public', s.restoreSchema, 'recovery'),
  // Nobody can sign in here, and a newer version may be the only way out.
  'recovery.updateState': op<UpdateState>()('public', nothing, 'recovery'),
  'recovery.checkUpdate': op<UpdateState>()('public', nothing, 'recovery'),
  'recovery.installUpdate': op<void>()('public', nothing, 'recovery'),

  'setup.saveDraft': op<void>()('public', s.setupDraftSchema, 'setup'),
  'setup.pickLogo': op<LogoFile | null>()('public', nothing, 'setup'),
  'setup.pickBackup': op<BackupPreview | null>()('public', nothing, 'setup'),
  'setup.restore': op<AppState>()('public', s.restoreSchema, 'setup'),
  'setup.complete': op<{ recoveryCode: string }>()('public', s.setupSchema, 'setup'),

  'auth.me': op<SessionUser | null>()('public', nothing),
  'auth.login': op<SessionUser>()('public', s.loginSchema),
  'auth.logout': op<void>()('public', nothing),
  'auth.guideSeen': op<SessionUser>()('authenticated', nothing),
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
  'settings.setFeature': op<void>()('settings.manage', s.featureSwitchSchema),

  'sizes.list': op<BottleSize[]>()('authenticated', nothing),
  'sizes.save': op<BottleSize>()('products.manage', s.bottleSizeSchema),
  'sizes.remove': op<void>()('products.manage', s.idSchema),

  'products.list': op<ProductSummary[]>()('products.view', nothing),
  'products.save': op<ProductSummary>()('products.manage', s.productSchema),
  'products.setActive': op<ProductSummary>()('products.manage', s.idSchema.extend({ isActive: z.boolean() })),
  'products.remove': op<void>()('products.manage', s.idSchema),
  'products.pickImage': op<LogoFile | null>()('products.manage', nothing),

  'stock.items': op<StockItem[]>()('stock.view', nothing),
  'stock.saveItem': op<StockItem>()('stock.create', s.stockItemSchema),
  'stock.setItemActive': op<StockItem>()('stock.create', s.idSchema.extend({ isActive: z.boolean() })),
  'stock.removeItem': op<void>()('stock.create', s.idSchema),
  'stock.receive': op<void>()('stock.create', s.receiveSchema),
  'stock.prepare': op<void>()('stock.create', s.prepareSchema),
  'stock.adjust': op<StockItem>()('stock.adjust', s.adjustSchema),
  'stock.withdraw': op<StockItem>()('stock.adjust', s.withdrawSchema),
  'stock.movements': op<MovementPage>()('stock.view', s.movementQuerySchema),
  'suppliers.list': op<Supplier[]>()('stock.view', nothing),
  'suppliers.save': op<Supplier>()('stock.create', s.supplierSchema),
  'suppliers.remove': op<void>()('stock.create', s.idSchema),

  'customers.list': op<CustomerSummary[]>()('customers.view', nothing),
  'customers.get': op<CustomerDetail>()('customers.view', s.idSchema),
  'customers.save': op<CustomerSummary>()('customers.manage', s.customerSchema),
  'customers.setActive': op<CustomerSummary>()('customers.manage', s.idSchema.extend({ isActive: z.boolean() })),
  'customers.remove': op<void>()('customers.delete', s.idSchema),

  'loyalty.rules': op<ListedRule[]>()('customers.view', nothing),
  'loyalty.saveRule': op<LoyaltyRule>()('loyalty.manage', s.loyaltyRuleSchema),
  'loyalty.choices': op<LoyaltyChoices>()('loyalty.manage', nothing),
  'loyalty.members': op<LoyaltyMember[]>()('customers.view', nothing),

  'sales.catalog': op<Catalog>()('sales.create', nothing),
  'sales.quote': op<Quote>()('sales.create', s.cartSchema),
  'sales.create': op<SaleDetail>()('sales.create', s.saleSchema),
  'sales.list': op<SalePage>()('sales.view', s.saleQuerySchema),
  'sales.get': op<SaleDetail>()('sales.view', s.idSchema),
  'sales.refund': op<SaleDetail>()('sales.cancel', s.refundSchema),

  'cash.state': op<CashState>()('cash.manage', nothing),
  'cash.open': op<void>()('cash.manage', s.openCashSchema),
  'cash.close': op<{ differenceMillimes: number | null }>()('cash.manage', s.closeCashSchema),
  'cash.move': op<void>()('finance.manage', s.cashMoveSchema),
  'cash.sessions': op<CashSessionPage>()('finance.view', s.cashQuerySchema),

  'finance.summary': op<FinanceSummary>()('finance.view', s.periodSchema),
  'finance.journal': op<JournalPage>()('finance.view', s.journalQuerySchema),
  'expenses.list': op<ExpenseList>()('finance.view', s.periodSchema),
  'expenses.create': op<void>()('finance.manage', s.expenseSchema),
  'expenses.cancel': op<void>()('finance.manage', s.idSchema),

  'dashboard.get': op<Dashboard>()('dashboard.view', s.periodSchema),
  'reports.get': op<Report>()('reports.view', s.periodSchema),
  'reports.export': op<ExportedFile | null>()('reports.view', s.exportSchema),
  'reports.openLast': op<void>()('reports.view', nothing),

  'backups.state': op<BackupState>()('backups.manage', nothing),
  'backups.create': op<ExportedFile | null>()('backups.manage', nothing),
  'backups.configure': op<void>()('backups.manage', s.backupPlanSchema),
  'backups.pickFolder': op<void>()('backups.manage', nothing),
  'backups.forgetFolder': op<void>()('backups.manage', nothing),
  'backups.openFolder': op<void>()('backups.manage', nothing),
  'backups.whatsapp': op<ExportedFile>()('backups.manage', s.whatsappSchema),
  'backups.pick': op<BackupPreview | null>()('backups.manage', nothing),
  'backups.drop': op<BackupPreview | null>()('backups.manage', s.droppedFileSchema),
  'backups.preview': op<BackupPreview>()('backups.manage', s.idSchema),
  'backups.restore': op<AppState>()('backups.manage', s.confirmedRestoreSchema),

  'updates.state': op<UpdateState>()('updates.manage', nothing),
  'updates.check': op<UpdateState>()('updates.manage', nothing),
  'updates.install': op<void>()('updates.manage', nothing),

  'audit.list': op<AuditPage>()('audit.view', s.auditQuerySchema)
} as const

export type Contract = typeof contract
export type Channel = keyof Contract

export type InputOf<C extends Channel> = z.input<Contract[C]['input']>
export type ParsedInputOf<C extends Channel> = z.output<Contract[C]['input']>
export type OutputOf<C extends Channel> = Contract[C] extends Operation<z.ZodType, infer O> ? O : never

type Domain = Channel extends `${infer D}.${string}` ? D : never
type ActionOf<D extends string> = Extract<Channel, `${D}.${string}`> extends `${D}.${infer A}` ? A : never
type Call<C extends Channel> = C extends FileChannel
  ? (file: File) => Promise<Result<OutputOf<C>>>
  : undefined extends InputOf<C>
    ? () => Promise<Result<OutputOf<C>>>
    : (input: InputOf<C>) => Promise<Result<OutputOf<C>>>

/** What the preload script exposes as `window.misk`. */
export type MiskApi = {
  [D in Domain]: { [A in ActionOf<D>]: `${D}.${A}` extends Channel ? Call<`${D}.${A}`> : never }
}
