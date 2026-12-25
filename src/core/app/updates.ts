import { AppError } from '@shared/result'
import type { AvailableUpdate, UpdateState, UpdateStatus } from '@shared/types'
import type { Logger } from './logger'

/** Where new versions come from. Main provides GitHub; tests fake it. */
export interface UpdateSource {
  /** Null when nothing newer is published. */
  check(): Promise<AvailableUpdate | null>
  /** Resolves once the whole file is there and its checksum is right. */
  download(onProgress: (percent: number) => void): Promise<void>
  /** Closes the application, installs, and opens it again. Throws if it cannot start. */
  install(): void
}

/** Codes of electron-updater and of Chromium's network layer. */
function explain(error: unknown): string {
  const text = error instanceof Error ? `${(error as { code?: string }).code ?? ''} ${error.message}` : String(error)
  if (/INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NETWORK_CHANGED|ADDRESS_UNREACHABLE|ENOTFOUND|EAI_AGAIN/.test(text)) {
    return "Pas de connexion à Internet. L'application continue de fonctionner sans."
  }
  if (/CHECKSUM|SIGNATURE/i.test(text)) {
    return 'Le fichier téléchargé est incomplet ou modifié. Il a été refusé et votre version reste en place.'
  }
  if (/CONTENT_LENGTH_MISMATCH|CONNECTION_|TIMED_OUT|ECONNRESET|ETIMEDOUT/.test(text)) {
    return 'La connexion a été coupée. Réessayez quand elle sera meilleure : votre version reste en place.'
  }
  if (/ENOSPC/.test(text)) return 'Le disque est plein. Libérez de la place, puis réessayez.'
  return "Le service de mise à jour n'a pas répondu correctement. Réessayez plus tard."
}

/** Finds and downloads new versions in the background. Never installs on its own. */
export function updateService(source: UpdateSource | null, currentVersion: string, now: () => Date, logger: Logger) {
  let status: UpdateStatus = source ? 'idle' : 'unsupported'
  let available: AvailableUpdate | null = null
  let percent: number | null = null
  let checkedAt: number | null = null
  let problem: string | null = null
  let running: Promise<void> | null = null

  // Read through a function: the status changes while `run` waits.
  const isInstalling = (): boolean => status === 'installing'

  const run = async (from: UpdateSource): Promise<void> => {
    // A version that is ready stays offered while a newer one is looked for.
    const ready = status === 'ready' ? available : null
    if (!ready) status = 'checking'
    problem = null
    let isDownloading = false
    try {
      const found = await from.check()
      if (isInstalling()) return
      checkedAt = now().getTime()
      if (ready && found?.version === ready.version) return
      available = found
      if (!found) {
        status = 'current'
        return
      }
      isDownloading = true
      status = 'downloading'
      percent = 0
      await from.download((value) => {
        percent = Math.min(100, Math.max(0, Math.floor(value)))
      })
      status = 'ready'
      logger.info(`Update ${found.version} is ready`)
    } catch (error) {
      if (isInstalling()) return
      logger.info(`Update check stopped: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
      if (ready && !isDownloading) return
      status = 'idle'
      problem = explain(error)
    } finally {
      percent = null
    }
  }

  return {
    state: (): UpdateState => ({ currentVersion, status, available, percent, checkedAt, problem }),

    isInstalling,

    /** Never rejects: being offline is a normal day for this application. */
    check(): Promise<void> {
      if (!source || isInstalling()) return Promise.resolve()
      running ??= run(source).finally(() => {
        running = null
      })
      return running
    },

    /** `prepare` saves the data. If it fails, nothing is installed. */
    async install(prepare: (update: AvailableUpdate) => Promise<void>): Promise<void> {
      if (!source || status !== 'ready' || !available) {
        throw new AppError('INVALID_STATE', "Aucune mise à jour n'est prête à être installée.")
      }
      status = 'installing'
      problem = null
      try {
        await prepare(available)
        source.install()
      } catch (error) {
        status = 'ready'
        if (error instanceof AppError) throw error
        logger.error('Installer did not start', error)
        throw new AppError('CONFLICT', "L'installation n'a pas pu démarrer. Votre version reste en place.")
      }
    }
  }
}
