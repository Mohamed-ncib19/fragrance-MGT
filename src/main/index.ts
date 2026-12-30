import path from 'node:path'
import { app, BrowserWindow, dialog, Menu, session } from 'electron'
import { fileLogger } from '@core/app/logger'
import { Application } from '@core/app/application'
import { appPaths } from '@core/app/paths'
import { createDesktop } from './desktop'
import { registerIpc } from './ipc'
import { registerProtocolScheme, serveRenderer } from './protocol'
import { githubUpdates } from './updater'
import { createWindow } from './window'

// One data folder for every way of starting the application. It keeps the name
// the application had until 0.5.0: the boutique's data is in there. An explicit
// --user-data-dir (automated tests) still wins.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Misk Fragrance'))
}

registerProtocolScheme()
// Date fields and system dialogs follow the interface, not the Windows language.
app.commandLine.appendSwitch('lang', 'fr')

const paths = appPaths(
  app.getPath('userData'),
  app.isPackaged ? path.join(process.resourcesPath, 'drizzle') : path.join(app.getAppPath(), 'drizzle')
)
const logger = fileLogger(paths.logs)

process.on('uncaughtException', (error) => logger.error('Uncaught exception', error))
process.on('unhandledRejection', (error) => logger.error('Unhandled rejection', error))

/** Soon after the start, then regularly: a day is saved even if the till stays on. */
const FIRST_BACKUP_MS = 30_000
const BACKUP_CHECK_MS = 15 * 60_000
const FIRST_UPDATE_MS = 10_000
const UPDATE_CHECK_MS = 4 * 3_600_000

let window: BrowserWindow | null = null
let application: Application | null = null

// Two processes on one database would show each other stale figures.
if (!app.requestSingleInstanceLock()) {
  app.exit(0)
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.show()
    window?.focus()
  })
  app.whenReady().then(boot).catch(failToStart)
}

async function boot(): Promise<void> {
  Menu.setApplicationMenu(null)
  // Copying the recovery code is the only browser permission ever needed.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) =>
    answer(permission === 'clipboard-sanitized-write')
  )
  application = new Application({
    paths,
    version: app.getVersion(),
    logger,
    updates: githubUpdates(logger),
    desktop: createDesktop(() => window)
  })
  serveRenderer(path.join(import.meta.dirname, '../renderer'), (id) => application?.image(id) ?? null)
  registerIpc(application, () => window)

  window = createWindow()
  const windowId = window.webContents.id
  window.on('closed', () => {
    application?.endSession(windowId)
    window = null
  })

  const backUp = (): void => void application?.runScheduled()
  setTimeout(backUp, FIRST_BACKUP_MS)
  setInterval(backUp, BACKUP_CHECK_MS)

  const lookForUpdate = (): void => void application?.checkForUpdate()
  setTimeout(lookForUpdate, FIRST_UPDATE_MS)
  setInterval(lookForUpdate, UPDATE_CHECK_MS)
}

/** Without a window, the process would keep the lock and block later starts. */
function failToStart(error: unknown): void {
  logger.error('Startup failed', error)
  dialog.showErrorBox(
    'FragDesk ne peut pas démarrer',
    `Vos données n'ont pas été modifiées.\n\nLe détail se trouve dans :\n${paths.logs}`
  )
  app.exit(1)
}

app.on('window-all-closed', () => app.quit())
app.on('will-quit', () => application?.close())
