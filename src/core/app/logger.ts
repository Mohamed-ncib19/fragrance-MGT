import fs from 'node:fs'
import path from 'node:path'

export interface Logger {
  info(message: string): void
  error(message: string, error?: unknown): void
}

const MAX_BYTES = 1_000_000

/** Technical log. Never write business data or anything a user typed here. */
export function fileLogger(dir: string): Logger {
  const file = path.join(dir, 'misk.log')
  const write = (level: string, message: string): void => {
    try {
      fs.mkdirSync(dir, { recursive: true })
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) {
        fs.renameSync(file, path.join(dir, 'misk.previous.log'))
      }
      fs.appendFileSync(file, `${new Date().toISOString()} ${level} ${message}\n`)
    } catch {
      // A full disk must not turn a log line into a crash.
    }
  }
  return {
    info: (message) => write('INFO ', message),
    error: (message, error) => {
      const detail = error instanceof Error ? (error.stack ?? error.message) : (error ?? '')
      write('ERROR', `${message} ${String(detail)}`.trim())
    }
  }
}

export const silentLogger: Logger = { info: () => {}, error: () => {} }
