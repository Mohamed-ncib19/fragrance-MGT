import fs from 'node:fs'
import path from 'node:path'
import { contract, type Channel, type InputOf, type OutputOf, type ParsedInputOf } from '@shared/ipc/contract'
import { AppError, type Result } from '@shared/result'
import type { AppState, BackupPreview, StartupStatus } from '@shared/types'
import { copyImages, leaveSingleFile, prepare, stage, swap, type Staged } from '../backup/restore'
import type { Db } from '../db/connection'
import { schemaVersion } from '../db/migrate'
import { accessService } from '../services/access'
import { loadActor, requirePermission, toSessionUser, type Actor } from '../services/actor'
import { attachmentService } from '../services/attachments'
import { listAudit, recordAudit } from '../services/audit'
import { authService } from '../services/auth'
import { backupService } from '../services/backups'
import { cashService } from '../services/cash'
import { catalogService } from '../services/catalog'
import type { ServiceContext } from '../services/context'
import { customerService } from '../services/customers'
import { exportService } from '../services/exports'
import { fileProblem } from '../services/files'
import { featureService } from '../services/features'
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
import { updateService, type UpdateSource } from './updates'

export type SaveFormat = 'pdf' | 'xlsx' | 'fragdesk'

/** What only the operating system can do. Main provides it; tests fake it. */
export interface Desktop {
  /** Path the user picked in the system dialog, or null if they cancelled. */
  pickImage(): Promise<string | null>
  openFolder(path: string): Promise<void>
  /** Path chosen for a new file, or null if they cancelled. */
  pickSave(suggestedName: string, format: SaveFormat): Promise<string | null>
  /** Backup chosen in a dialog that opens on `folder`, or null. */
  pickBackup(folder: string): Promise<string | null>
  pickFolder(): Promise<string | null>
  /** Prints a page of ours to PDF. Scripts in it never run. */
  renderPdf(html: string, footer: string): Promise<Buffer>
  openFile(path: string): Promise<void>
  /** Selected in its folder, ready to be dragged. */
  showFile(path: string): void
  /** Conversation with this number, digits only, in the person's own browser. */
  openWhatsApp(number: string): Promise<void>
}

export interface ApplicationOptions {
  paths: AppPaths
  version: string
  logger: Logger
  desktop: Desktop
  /** Null when this copy cannot update itself. */
  updates?: UpdateSource | null
  now?: () => Date
  passwordCost?: ScryptCost
}

function createServices(context: ServiceContext, desktop: Desktop, version: string) {
  const files = attachmentService(context)
  return {
    files,
    auth: authService(context),
    access: accessService(context),
    settings: settingsService(context, files),
    features: featureService(context),
    setup: setupService(context),
    catalog: catalogService(context),
    stock: stockService(context),
    customers: customerService(context),
    loyalty: loyaltyService(context),
    sales: salesService(context),
    cash: cashService(context),
    finance: financeService(context),
    reports: reportService(context),
    exports: exportService(context, desktop),
    backups: backupService(context, files, desktop, version)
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

/** Still answered while an update is being installed. */
const WHILE_INSTALLING: readonly string[] = ['app.state', 'updates.state', 'recovery.updateState'] satisfies Channel[]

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
  /** Backup unpacked and checked, waiting for a confirmation. */
  private staged: Staged | null = null
  private isRestoring = false
  /** Survives a restoration, and works without a database. */
  private readonly updates: ReturnType<typeof updateService>

  constructor(private readonly options: ApplicationOptions) {
    this.now = options.now ?? (() => new Date())
    this.updates = updateService(options.updates ?? null, options.version, this.now, options.logger)
    this.handlers = this.createHandlers()
    // Left by a crash: nothing in there is needed once the application starts.
    fs.rmSync(path.join(options.paths.root, 'temp'), { recursive: true, force: true })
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
      if (this.isRestoring && channel !== 'app.state') {
        throw new AppError('INVALID_STATE', 'Une restauration est en cours. Patientez quelques instants.')
      }
      if (this.updates.isInstalling() && !WHILE_INSTALLING.includes(channel)) {
        throw new AppError('INVALID_STATE', "La mise à jour s'installe. L'application va se rouvrir toute seule.")
      }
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
    const { paths, logger, passwordCost, desktop, version } = this.options
    const { status, db, safetyCopy } = start(paths, logger, this.now())
    this.status = status
    this.live = db && {
      db,
      services: createServices({ db, paths, now: this.now, ...(passwordCost && { passwordCost }) }, desktop, version)
    }
    if (safetyCopy) this.live?.services.backups.recordMigrationCopy(safetyCopy)
  }

  /** Called from time to time by the main process. Never disturbs the person at the till. */
  async runScheduled(): Promise<void> {
    if (this.status !== 'ready' || this.isRestoring || this.updates.isInstalling()) return
    try {
      await this.services.backups.runDue()
    } catch (error) {
      this.options.logger.error('Automatic backup failed', error)
    }
  }

  /** Called from time to time by the main process, whatever the state of the data. */
  checkForUpdate(): Promise<void> {
    return this.updates.check()
  }

  /** Saves the data, then hands over to the installer. Any failure leaves this version running. */
  private async installUpdate(actor: Actor | null): Promise<void> {
    const { logger, version } = this.options
    await this.updates.install(async (update) => {
      try {
        if (this.live && this.status === 'ready') {
          await this.services.backups.keep('update', actor)
          this.live.db.write((tx) =>
            recordAudit(tx, { at: this.now(), actor, action: 'update.started', before: { version }, after: { version: update.version } })
          )
        }
      } catch (error) {
        logger.error('Backup before update failed', error)
        const reason = fileProblem(error)?.message ?? "Une erreur inattendue s'est produite."
        throw new AppError('CONFLICT', `La sauvegarde préalable a échoué : rien n'a été installé. ${reason}`)
      }
    })
  }

  /** Unpacks and checks a backup. Nothing of the current data changes. */
  private async stage(source: string | null): Promise<BackupPreview | null> {
    if (!source) return null
    if (this.status === 'database_too_new') {
      throw new AppError('INVALID_STATE', "Vos données sont intactes : mettez l'application à jour.")
    }
    this.staged = null
    const live = this.status === 'ready' ? this.live?.db.orm : null
    const staged = await stage(source, this.options.paths, live ?? null, this.now())
    this.staged = staged
    return staged.preview
  }

  /**
   * Replaces the data with the staged backup. The current data is saved first,
   * and comes back if the restored one cannot be opened.
   */
  private async restore(token: string, actor: Actor | null): Promise<AppState> {
    const { paths, logger } = this.options
    const staged = this.staged
    if (staged?.preview.token !== token) throw new AppError('NOT_FOUND', 'Choisissez de nouveau la sauvegarde.')
    if (this.isRestoring) throw new AppError('CONFLICT', 'Une restauration est déjà en cours.')
    this.isRestoring = true
    try {
      const hadData = this.status === 'ready'
      const safetyCopy = hadData ? await this.services.backups.keep('restore', actor) : null
      prepare(staged, hadData ? (this.live?.db.orm ?? null) : null, { actor, at: this.now(), safetyCopy })
      copyImages(paths)

      const sessions = new Map(this.sessions)
      const isDamaged = this.live === null
      if (this.live) leaveSingleFile(this.live.db)
      this.close()
      let undo: (() => void) | null = null
      try {
        undo = swap(paths, staged, isDamaged, this.now())
        this.open()
        if (this.status !== 'ready') throw new Error(`Restored database refused: ${this.status}`)
      } catch (error) {
        this.close()
        undo?.()
        this.open()
        for (const [windowId, userId] of sessions) this.sessions.set(windowId, userId)
        throw error
      }
      logger.info(`Restored from ${staged.preview.fileName}`)
      this.staged = null
      fs.rmSync(paths.staging, { recursive: true, force: true })
      return this.state()
    } catch (error) {
      logger.error('Restoration failed', error)
      const reason = fileProblem(error)?.message ?? "Une erreur inattendue s'est produite."
      throw new AppError('CONFLICT', `La restauration n'a pas abouti. Vos données n'ont pas changé. ${reason}`)
    } finally {
      this.isRestoring = false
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

    // Answers at once: the download can take minutes.
    const checkUpdate = () => {
      void this.updates.check()
      return this.updates.state()
    }

    return {
      'app.state': () => this.state(),
      'app.info': () => ({
        name: 'FragDesk',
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
      'recovery.pickBackup': async () => this.stage(await desktop.pickBackup(paths.backups)),
      'recovery.restore': ({ token }) => this.restore(token, null),
      'recovery.updateState': () => this.updates.state(),
      'recovery.checkUpdate': checkUpdate,
      'recovery.installUpdate': () => this.installUpdate(null),

      'setup.saveDraft': (draft) => {
        this.services.setup.saveDraft(draft)
        this.status = 'setup_in_progress'
      },
      'setup.pickLogo': pickLogo,
      'setup.pickBackup': async () => this.stage(await desktop.pickBackup(paths.backups)),
      'setup.restore': ({ token }) => this.restore(token, null),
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
        const { live } = this
        const actor = await this.services.auth.login(input)
        // The accounts may have been replaced while the password was checked.
        if (live !== this.live) throw new AppError('INVALID_STATE', 'Les données ont été restaurées. Reconnectez-vous.')
        this.sessions.set(windowId, actor.id)
        return toSessionUser(actor)
      },
      'auth.logout': (_input, { windowId }) => {
        const actor = this.currentActor(windowId)
        this.sessions.delete(windowId)
        if (actor) this.services.auth.logout(actor)
      },
      'auth.guideSeen': (_input, call) => toSessionUser(this.services.auth.markGuideSeen(signedIn(call))),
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
      'settings.setFeature': (input, call) => this.services.features.set(signedIn(call), input),

      'sizes.list': () => this.services.catalog.listSizes(),
      'sizes.save': (input, call) => this.services.catalog.saveSize(signedIn(call), input),
      'sizes.remove': ({ id }, call) => this.services.catalog.removeSize(signedIn(call), id),
      'products.list': (_input, call) => this.services.catalog.listProducts(signedIn(call)),
      'products.save': (input, call) => this.services.catalog.saveProduct(signedIn(call), input),
      'products.setActive': (input, call) => this.services.catalog.setProductActive(signedIn(call), input),
      'products.remove': ({ id }, call) => this.services.catalog.removeProduct(signedIn(call), id),
      'products.pickImage': pickLogo,

      'stock.items': (_input, call) => this.services.stock.listItems(signedIn(call)),
      'stock.saveItem': (input, call) => this.services.stock.saveItem(signedIn(call), input),
      'stock.setItemActive': (input, call) => this.services.stock.setItemActive(signedIn(call), input),
      'stock.removeItem': ({ id }, call) => this.services.stock.removeItem(signedIn(call), id),
      'stock.receive': (input, call) => this.services.stock.receive(signedIn(call), input),
      'stock.prepare': (input, call) => this.services.stock.prepare(signedIn(call), input),
      'stock.adjust': (input, call) => this.services.stock.adjust(signedIn(call), input),
      'stock.withdraw': (input, call) => this.services.stock.withdraw(signedIn(call), input),
      'stock.movements': (query, call) => this.services.stock.movements(signedIn(call), query),
      'suppliers.list': (_input, call) => this.services.stock.listSuppliers(signedIn(call)),
      'suppliers.save': (input, call) => this.services.stock.saveSupplier(signedIn(call), input),
      'suppliers.remove': ({ id }, call) => this.services.stock.removeSupplier(signedIn(call), id),

      'customers.list': (_input, call) => this.services.customers.list(signedIn(call)),
      'customers.get': ({ id }, call) => this.services.customers.get(signedIn(call), id),
      'customers.save': (input, call) => this.services.customers.save(signedIn(call), input),
      'customers.setActive': (input, call) => this.services.customers.setActive(signedIn(call), input),
      'customers.remove': ({ id }, call) => this.services.customers.remove(signedIn(call), id),

      'loyalty.rules': (_input, call) => this.services.loyalty.listRules(signedIn(call)),
      'loyalty.saveRule': (input, call) => this.services.loyalty.saveRule(signedIn(call), input),
      'loyalty.choices': (_input, call) => this.services.loyalty.choices(signedIn(call)),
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

      'backups.state': (_input, call) => this.services.backups.state(signedIn(call)),
      'backups.create': (_input, call) => this.services.backups.create(signedIn(call)),
      'backups.configure': async (input, call) => {
        this.services.backups.configure(signedIn(call), input)
        await this.runScheduled()
      },
      'backups.pickFolder': async (_input, call) => {
        const folder = await desktop.pickFolder()
        if (!folder) return
        await this.services.backups.setFolder(signedIn(call), folder)
        // A first copy at once: the person sees that the place works.
        await this.runScheduled()
      },
      'backups.forgetFolder': (_input, call) => this.services.backups.setFolder(signedIn(call), null),
      'backups.openFolder': () => {
        fs.mkdirSync(paths.backups, { recursive: true })
        return desktop.openFolder(paths.backups)
      },
      'backups.whatsapp': (input, call) => this.services.backups.whatsapp(signedIn(call), input),
      'backups.pick': async () => this.stage(await desktop.pickBackup(paths.backups)),
      'backups.drop': ({ path: file }) => {
        // Dragged straight from a web page, it is not on this computer yet.
        if (!path.isAbsolute(file)) throw new AppError('VALIDATION', "Ce fichier n'est pas encore sur cet ordinateur. Téléchargez-le d'abord, puis déposez-le ici.")
        return this.stage(file)
      },
      'backups.preview': async ({ id }, call) => {
        const preview = await this.stage(this.services.backups.locate(signedIn(call), id))
        if (!preview) throw new AppError('NOT_FOUND', "Cette sauvegarde n'existe plus.")
        return preview
      },
      'backups.restore': async ({ token, password }, call) => {
        const actor = signedIn(call)
        await this.services.auth.confirmPassword(actor, password)
        return this.restore(token, actor)
      },

      'updates.state': () => this.updates.state(),
      'updates.check': checkUpdate,
      'updates.install': (_input, call) => this.installUpdate(signedIn(call)),

      'audit.list': (query, call) => {
        if (!this.live) throw new AppError('INVALID_STATE', "La base de données n'est pas ouverte.")
        return listAudit(this.live.db.orm, signedIn(call), query)
      }
    }
  }
}
