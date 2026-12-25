import { contract, type Channel, type InputOf, type OutputOf, type ParsedInputOf } from '@shared/ipc/contract'
import { AppError, type Result } from '@shared/result'
import type { AppState, StartupStatus } from '@shared/types'
import type { Db } from '../db/connection'
import { schemaVersion } from '../db/migrate'
import { accessService } from '../services/access'
import { loadActor, requirePermission, toSessionUser, type Actor } from '../services/actor'
import { attachmentService } from '../services/attachments'
import { listAudit } from '../services/audit'
import { authService } from '../services/auth'
import { cashService } from '../services/cash'
import { catalogService } from '../services/catalog'
import type { ServiceContext } from '../services/context'
import { customerService } from '../services/customers'
import { exportService } from '../services/exports'
import { financeService } from '../services/finance'
import { loyaltyService } from '../services/loyalty'
import type { ScryptCost } from '../services/password'
import { reportService } from '../services/reports'
import { salesService } from '../services/sales'
import { settingsService } from '../services/settings'
import { setupService } from '../services/setup'
import { stockService } from '../services/stock'
import type { Logger } from './logger'
import type { AppPaths } from './paths'
import { setAside, start } from './startup'

/** What only the operating system can do. Main provides it; tests fake it. */
export interface Desktop {
  /** Path the user picked in the system dialog, or null if they cancelled. */
  pickImage(): Promise<string | null>
  openFolder(path: string): Promise<void>
  /** Path chosen for a new file, or null if they cancelled. */
  pickSave(suggestedName: string, format: 'pdf' | 'xlsx'): Promise<string | null>
  /** Prints a page of ours to PDF. Scripts in it never run. */
  renderPdf(html: string, footer: string): Promise<Buffer>
  openFile(path: string): Promise<void>
}

export interface ApplicationOptions {
  paths: AppPaths
  version: string
  logger: Logger
  desktop: Desktop
  now?: () => Date
  passwordCost?: ScryptCost
}

function createServices(context: ServiceContext, desktop: Desktop) {
  const files = attachmentService(context)
  return {
    files,
    auth: authService(context),
    access: accessService(context),
    settings: settingsService(context, files),
    setup: setupService(context),
    catalog: catalogService(context),
    stock: stockService(context),
    customers: customerService(context),
    loyalty: loyaltyService(context),
    sales: salesService(context),
    cash: cashService(context),
    finance: financeService(context),
    reports: reportService(context),
    exports: exportService(context, desktop)
  }
}

interface Live {
  db: Db
  services: ReturnType<typeof createServices>
}

/** Who is asking. `actor` is null only in public operations. */
interface Call {
  windowId: number
  actor: Actor | null
}

type Handlers = {
  [C in Channel]: (input: ParsedInputOf<C>, call: Call) => OutputOf<C> | Promise<OutputOf<C>>
}

const PHASES: Record<StartupStatus, 'setup' | 'ready' | 'recovery'> = {
  fresh: 'setup',
  setup_in_progress: 'setup',
  ready: 'ready',
  database_missing: 'recovery',
  database_corrupt: 'recovery',
  database_too_new: 'recovery',
  migration_failed: 'recovery'
}

export class Application {
  private status: StartupStatus = 'database_missing'
  private live: Live | null = null
  /** Window id → user id. In memory only: closing the app signs out. */
  private readonly sessions = new Map<number, number>()
  private readonly now: () => Date
  private readonly handlers: Handlers

  constructor(private readonly options: ApplicationOptions) {
    this.now = options.now ?? (() => new Date())
    this.handlers = this.createHandlers()
    this.open()
  }

  close(): void {
    this.sessions.clear()
    this.live?.db.close()
    this.live = null
  }

  endSession(windowId: number): void {
    this.sessions.delete(windowId)
  }

  /**
   * The only way in. Order matters: known operation, right moment, identity,
   * permission, then input. Someone without the right learns nothing about it.
   */
  async dispatch<C extends Channel>(channel: C, input: InputOf<C>, windowId: number): Promise<Result<OutputOf<C>>>
  async dispatch(channel: string, input: unknown, windowId: number): Promise<Result<unknown>>
  async dispatch(channel: string, input: unknown, windowId: number): Promise<Result<unknown>> {
    try {
      if (!Object.hasOwn(contract, channel)) throw new AppError('NOT_FOUND', 'Opération inconnue.')
      const operation = contract[channel as Channel]
      if (operation.when !== 'any' && operation.when !== PHASES[this.status]) {
        throw new AppError('INVALID_STATE', "Cette action n'est pas disponible pour le moment.")
      }

      let actor: Actor | null = null
      if (operation.access !== 'public') {
        actor = this.currentActor(windowId)
        if (!actor) throw new AppError('UNAUTHENTICATED', 'Votre session a pris fin. Reconnectez-vous.')
        if (actor.mustChangePassword && channel !== 'auth.changePassword') {
          throw new AppError('PASSWORD_CHANGE_REQUIRED', "Choisissez d'abord un nouveau mot de passe.")
        }
        if (operation.access !== 'authenticated') requirePermission(actor, operation.access)
      }

      const parsed = operation.input.safeParse(input)
      if (!parsed.success) {
        const fields: Record<string, string> = {}
        for (const issue of parsed.error.issues) fields[issue.path.join('.')] ??= issue.message
        throw new AppError('VALIDATION', 'Vérifiez les champs signalés.', fields)
      }

      const handler = this.handlers[channel as Channel] as (input: unknown, call: Call) => unknown
      return { ok: true, data: await handler(parsed.data, { windowId, actor }) }
    } catch (error) {
      if (error instanceof AppError) {
        const { code, message, fields } = error
        return { ok: false, error: fields ? { code, message, fields } : { code, message } }
      }
      this.options.logger.error(`Operation ${channel} failed`, error)
      return {
        ok: false,
        error: { code: 'INTERNAL', message: "Une erreur inattendue s'est produite. Rien n'a été enregistré." }
      }
    }
  }

  /** Stored image, for the window's <img> tags. Null when it does not exist. */
  image(id: number): { file: string; mime: string } | null {
    return this.live?.services.files.locate(id) ?? null
  }

  private open(): void {
    const { paths, logger, passwordCost, desktop } = this.options
    const { status, db } = start(paths, logger, this.now())
    this.status = status
    this.live = db && {
      db,
      services: createServices({ db, paths, now: this.now, ...(passwordCost && { passwordCost }) }, desktop)
    }
  }

  private reopen(): AppState {
    this.close()
    this.open()
    return this.state()
  }

  private currentActor(windowId: number): Actor | null {
    const userId = this.sessions.get(windowId)
    if (userId === undefined || !this.live) return null
    const actor = loadActor(this.live.db.orm, userId)
    if (!actor) this.sessions.delete(windowId)
    return actor
  }

  private get services(): Live['services'] {
    if (!this.live) throw new AppError('INVALID_STATE', "La base de données n'est pas ouverte.")
    return this.live.services
  }

  private state(): AppState {
    const { version, paths } = this.options
    const base = { status: this.status, version, dataFolder: paths.root, boutique: null, draft: null }
    if (this.status === 'ready') {
      const { name, logo } = this.services.settings.get()
      return { ...base, boutique: { name, logo } }
    }
    if (this.status === 'setup_in_progress') {
      const draft = this.services.setup.draft()
      return { ...base, draft: draft && { ...draft, logo: this.services.files.dataUrl(draft.boutique.logoId) } }
    }
    return base
  }

  private createHandlers(): Handlers {
    const { desktop, paths, version } = this.options
    const signedIn = (call: Call): Actor => {
      if (!call.actor) throw new AppError('UNAUTHENTICATED', 'Votre session a pris fin. Reconnectez-vous.')
      return call.actor
    }
    const pickLogo = async () => {
      const file = await desktop.pickImage()
      return file ? this.services.files.addImage(file) : null
    }

    return {
      'app.state': () => this.state(),
      'app.info': () => ({
        name: 'Misk Fragrance',
        version,
        dataFolder: paths.root,
        schemaVersion: this.live ? schemaVersion(this.live.db.sqlite) : 0
      }),
      'app.openDataFolder': () => desktop.openFolder(paths.root),

      'recovery.retry': () => this.reopen(),
      'recovery.openDataFolder': () => desktop.openFolder(paths.root),
      'recovery.startFresh': () => {
        // An older application must never replace a newer, healthy database.
        if (this.status === 'database_too_new') {
          throw new AppError('INVALID_STATE', "Vos données sont intactes : mettez l'application à jour.")
        }
        setAside(paths, this.now())
        return this.reopen()
      },

      'setup.saveDraft': (draft) => {
        this.services.setup.saveDraft(draft)
        this.status = 'setup_in_progress'
      },
      'setup.pickLogo': pickLogo,
      'setup.complete': async (input) => {
        const result = await this.services.setup.complete(input)
        this.status = 'ready'
        return result
      },

      'auth.me': (_input, { windowId }) => {
        const actor = this.currentActor(windowId)
        return actor && toSessionUser(actor)
      },
      'auth.login': async (input, { windowId }) => {
        this.sessions.delete(windowId)
        const actor = await this.services.auth.login(input)
        this.sessions.set(windowId, actor.id)
        return toSessionUser(actor)
      },
      'auth.logout': (_input, { windowId }) => {
        const actor = this.currentActor(windowId)
        this.sessions.delete(windowId)
        if (actor) this.services.auth.logout(actor)
      },
      'auth.changePassword': async (input, call) =>
        toSessionUser(await this.services.auth.changePassword(signedIn(call), input)),
      'auth.recoverOwner': (input) => this.services.auth.recoverOwner(input),
      'auth.renewRecoveryCode': ({ password }, call) =>
        this.services.auth.renewRecoveryCode(signedIn(call), password),

      'users.list': (_input, call) => this.services.access.listUsers(signedIn(call)),
      'users.create': (input, call) => this.services.access.createUser(signedIn(call), input),
      'users.update': (input, call) => this.services.access.updateUser(signedIn(call), input),
      'users.setActive': (input, call) => this.services.access.setUserActive(signedIn(call), input),
      'users.resetPassword': (input, call) => this.services.access.resetPassword(signedIn(call), input),

      'roles.list': (_input, call) => this.services.access.listRoles(signedIn(call)),
      'roles.create': (input, call) => this.services.access.createRole(signedIn(call), input),
      'roles.update': (input, call) => this.services.access.updateRole(signedIn(call), input),
      'roles.remove': ({ id }, call) => this.services.access.removeRole(signedIn(call), id),

      'settings.get': () => this.services.settings.get(),
      'settings.update': (input, call) => this.services.settings.update(signedIn(call), input),
      'settings.pickLogo': pickLogo,

      'sizes.list': () => this.services.catalog.listSizes(),
      'sizes.save': (input, call) => this.services.catalog.saveSize(signedIn(call), input),
      'sizes.remove': ({ id }, call) => this.services.catalog.removeSize(signedIn(call), id),
      'products.list': (_input, call) => this.services.catalog.listProducts(signedIn(call)),
      'products.save': (input, call) => this.services.catalog.saveProduct(signedIn(call), input),
      'products.setActive': (input, call) => this.services.catalog.setProductActive(signedIn(call), input),
      'products.pickImage': pickLogo,

      'stock.items': (_input, call) => this.services.stock.listItems(signedIn(call)),
      'stock.saveItem': (input, call) => this.services.stock.saveItem(signedIn(call), input),
      'stock.setItemActive': (input, call) => this.services.stock.setItemActive(signedIn(call), input),
      'stock.receive': (input, call) => this.services.stock.receive(signedIn(call), input),
      'stock.prepare': (input, call) => this.services.stock.prepare(signedIn(call), input),
      'stock.adjust': (input, call) => this.services.stock.adjust(signedIn(call), input),
      'stock.withdraw': (input, call) => this.services.stock.withdraw(signedIn(call), input),
      'stock.movements': (query, call) => this.services.stock.movements(signedIn(call), query),
      'suppliers.list': (_input, call) => this.services.stock.listSuppliers(signedIn(call)),
      'suppliers.save': (input, call) => this.services.stock.saveSupplier(signedIn(call), input),

      'customers.list': (_input, call) => this.services.customers.list(signedIn(call)),
      'customers.get': ({ id }, call) => this.services.customers.get(signedIn(call), id),
      'customers.save': (input, call) => this.services.customers.save(signedIn(call), input),
      'customers.setActive': (input, call) => this.services.customers.setActive(signedIn(call), input),

      'loyalty.rules': (_input, call) => this.services.loyalty.listRules(signedIn(call)),
      'loyalty.saveRule': (input, call) => this.services.loyalty.saveRule(signedIn(call), input),
      'loyalty.categories': (_input, call) => this.services.loyalty.listCategories(signedIn(call)),
      'loyalty.members': (_input, call) => this.services.loyalty.listMembers(signedIn(call)),

      'sales.catalog': (_input, call) => this.services.sales.catalog(signedIn(call)),
      'sales.quote': (cart, call) => this.services.sales.quote(signedIn(call), cart),
      'sales.create': (input, call) => this.services.sales.create(signedIn(call), input),
      'sales.list': (query, call) => this.services.sales.list(signedIn(call), query),
      'sales.get': ({ id }, call) => this.services.sales.get(signedIn(call), id),
      'sales.refund': (input, call) => this.services.sales.refund(signedIn(call), input),

      'cash.state': (_input, call) => this.services.cash.state(signedIn(call)),
      'cash.open': (input, call) => this.services.cash.open(signedIn(call), input),
      'cash.close': (input, call) => this.services.cash.close(signedIn(call), input),
      'cash.move': (input, call) => this.services.cash.move(signedIn(call), input),
      'cash.sessions': (query, call) => this.services.cash.sessions(signedIn(call), query),

      'finance.summary': (query, call) => this.services.finance.summary(signedIn(call), query),
      'finance.journal': (query, call) => this.services.finance.journal(signedIn(call), query),
      'expenses.list': (query, call) => this.services.finance.listExpenses(signedIn(call), query),
      'expenses.create': (input, call) => this.services.finance.addExpense(signedIn(call), input),
      'expenses.cancel': ({ id }, call) => this.services.finance.cancelExpense(signedIn(call), id),

      'dashboard.get': (query, call) => this.services.reports.dashboard(signedIn(call), query),
      'reports.get': (query, call) => this.services.reports.report(signedIn(call), query),
      'reports.export': (query, call) => this.services.exports.report(signedIn(call), query),
      'reports.openLast': (_input, call) => this.services.exports.openLast(signedIn(call)),

      'audit.list': (query, call) => {
        if (!this.live) throw new AppError('INVALID_STATE', "La base de données n'est pas ouverte.")
        return listAudit(this.live.db.orm, signedIn(call), query)
      }
    }
  }
}
