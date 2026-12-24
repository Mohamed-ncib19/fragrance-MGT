import { dialog, shell, type BrowserWindow, type OpenDialogOptions } from 'electron'
import type { Desktop } from '@core/app/application'

export function createDesktop(getWindow: () => BrowserWindow | null): Desktop {
  return {
    async pickImage() {
      const options: OpenDialogOptions = {
        title: 'Choisir une image',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
      }
      const window = getWindow()
      const { canceled, filePaths } = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options)
      return canceled ? null : (filePaths[0] ?? null)
    },
    async openFolder(path) {
      await shell.openPath(path)
    }
  }
}
