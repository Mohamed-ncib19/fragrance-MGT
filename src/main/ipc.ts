import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type { Application } from '@core/app/application'
import { CHANNELS } from '@shared/ipc/channels'
import type { Result } from '@shared/result'
import { APP_ORIGIN } from './protocol'
import { devServerUrl } from './window'

/** Accepts only the main frame of our own window, showing our own page. */
function isTrusted(event: IpcMainInvokeEvent, window: BrowserWindow | null): boolean {
  const frame = event.senderFrame
  if (!window || !frame || event.sender !== window.webContents || frame !== window.webContents.mainFrame) {
    return false
  }
  const expected = devServerUrl()
  // URL.origin is "null" for custom schemes, hence the prefix check.
  return expected ? new URL(frame.url).origin === new URL(expected).origin : frame.url.startsWith(`${APP_ORIGIN}/`)
}

/** One handler per listed operation; there is no catch-all channel. */
export function registerIpc(application: Application, getWindow: () => BrowserWindow | null): void {
  for (const channel of CHANNELS) {
    ipcMain.handle(channel, (event, input: unknown): Promise<Result<unknown>> | Result<never> => {
      if (!isTrusted(event, getWindow())) {
        return { ok: false, error: { code: 'FORBIDDEN', message: 'Accès refusé.' } }
      }
      return application.dispatch(channel as string, input, event.sender.id)
    })
  }
}
