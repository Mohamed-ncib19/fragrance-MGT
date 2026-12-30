import { BrowserWindow, dialog, shell, type OpenDialogOptions, type SaveDialogOptions } from 'electron'
import type { Desktop, SaveFormat } from '@core/app/application'
import { BACKUP_EXTENSION, OLD_BACKUP_EXTENSION } from '@core/backup/archive'
import { escapeHtml } from '@core/documents/html'

const FORMATS: Record<SaveFormat, { title: string; name: string }> = {
  pdf: { title: 'Enregistrer le rapport', name: 'Document PDF' },
  xlsx: { title: 'Enregistrer le rapport', name: 'Classeur Excel' },
  fragdesk: { title: 'Enregistrer la sauvegarde', name: 'Sauvegarde FragDesk' }
}

export function createDesktop(getWindow: () => BrowserWindow | null): Desktop {
  const pickOne = async (options: OpenDialogOptions): Promise<string | null> => {
    const window = getWindow()
    const { canceled, filePaths } = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    return canceled ? null : (filePaths[0] ?? null)
  }

  return {
    pickImage: () =>
      pickOne({
        title: 'Choisir une image', properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
      }),
    pickBackup: (folder) =>
      pickOne({
        title: 'Choisir une sauvegarde', properties: ['openFile'], defaultPath: folder,
        filters: [{ name: FORMATS[BACKUP_EXTENSION].name, extensions: [BACKUP_EXTENSION, OLD_BACKUP_EXTENSION, 'sqlite'] }]
      }),
    pickFolder: () => pickOne({ title: 'Choisir le dossier des sauvegardes', properties: ['openDirectory', 'createDirectory'] }),
    async pickSave(suggestedName, format) {
      const options: SaveDialogOptions = {
        title: FORMATS[format].title,
        defaultPath: suggestedName,
        filters: [{ name: FORMATS[format].name, extensions: [format] }]
      }
      const window = getWindow()
      const { canceled, filePath } = window
        ? await dialog.showSaveDialog(window, options)
        : await dialog.showSaveDialog(options)
      return canceled || !filePath ? null : filePath
    },
    async renderPdf(html, footer) {
      const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
      try {
        await page.loadURL('about:blank')
        // Parsed as an inert document: scripts it could contain never run.
        await page.webContents.executeJavaScript(
          `document.replaceChild(document.adoptNode(new DOMParser().parseFromString(${JSON.stringify(html)}, 'text/html').documentElement), document.documentElement); document.fonts.ready.then(() => true)`
        )
        return await page.webContents.printToPDF({
          pageSize: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
          footerTemplate: `<div style="width:100%;padding:0 1.5cm;font:7pt 'Segoe UI',sans-serif;color:#6d625a;display:flex;justify-content:space-between"><span>${escapeHtml(footer)}</span><span>Page <span class="pageNumber"></span> sur <span class="totalPages"></span></span></div>`,
          margins: { top: 0.6, bottom: 0.7, left: 0.6, right: 0.6 }
        })
      } finally {
        page.destroy()
      }
    },
    async openFolder(path) {
      await shell.openPath(path)
    },
    async openFile(path) {
      await shell.openPath(path)
    },
    showFile: (path) => shell.showItemInFolder(path),
    openWhatsApp: (number) => shell.openExternal(`https://web.whatsapp.com/send?phone=${encodeURIComponent(number)}`)
  }
}
