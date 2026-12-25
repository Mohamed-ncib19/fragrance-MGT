import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { NsisUpdater, type ProgressInfo } from 'electron-updater'
import type { Logger } from '@core/app/logger'
import type { UpdateSource } from '@core/app/updates'

/**
 * Versions published on GitHub, read without any account. Their address is
 * written in app-update.yml when the application is packaged.
 */
export function githubUpdates(logger: Logger): UpdateSource | null {
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return null

  const updater = new NsisUpdater()
  // Nothing is installed without a click, nor behind the back of the person who closes.
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  updater.disableWebInstaller = true
  // Being offline is not an error worth an ERROR line.
  const note = (message?: unknown): void => logger.info(`Updater: ${String(message).split('\n')[0]}`)
  updater.logger = { info: note, warn: note, error: note }
  // Failures also reject the promises below; without a listener they would crash.
  updater.on('error', () => undefined)

  return {
    async check() {
      const result = await updater.checkForUpdates()
      if (!result?.isUpdateAvailable) return null
      const { version, releaseDate, releaseNotes } = result.updateInfo
      const publishedAt = Date.parse(releaseDate)
      return {
        version,
        publishedAt: Number.isNaN(publishedAt) ? null : publishedAt,
        notes: typeof releaseNotes === 'string' ? releaseNotes : ''
      }
    },
    async download(onProgress) {
      const listener = ({ percent }: ProgressInfo): void => onProgress(percent)
      updater.on('download-progress', listener)
      try {
        await updater.downloadUpdate()
      } finally {
        updater.off('download-progress', listener)
      }
    },
    install() {
      let failure: Error | null = null
      const listener = (error: Error): void => {
        failure = error
      }
      updater.on('error', listener)
      updater.quitAndInstall(true, true)
      updater.off('error', listener)
      if (failure) throw failure
    }
  }
}
