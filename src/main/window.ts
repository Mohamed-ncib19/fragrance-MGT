import path from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import { APP_ORIGIN } from './protocol'

/** Set by electron-vite during development, never honoured once installed. */
export const devServerUrl = (): string | undefined =>
  app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']

export function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Misk Fragrance',
    backgroundColor: '#f6f1e7',
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged,
      spellcheck: false
    }
  })
  window.once('ready-to-show', () => window.show())

  // The window only ever shows the application itself.
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  void window.loadURL(devServerUrl() ?? `${APP_ORIGIN}/`)
  return window
}
