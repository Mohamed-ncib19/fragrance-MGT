import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test'
import type { MiskApi } from '../../src/shared/ipc/contract'

declare global {
  interface Window {
    misk: MiskApi
  }
}

export const OWNER = { username: 'amira', password: 'jasmin-de-nuit' }

export interface Boutique {
  dataDir: string
  open(): Promise<{ app: ElectronApplication; page: Page }>
  /** Fills the setup through the same bridge as the interface. Demonstration data. */
  configure(page: Page): Promise<string>
}

export const test = base.extend<{ boutique: Boutique }>({
  // eslint-disable-next-line no-empty-pattern -- required by Playwright
  boutique: async ({}, use) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'misk-e2e-'))
    const running: ElectronApplication[] = []
    await use({
      dataDir,
      async open() {
        const app = await _electron.launch({ args: ['.', `--user-data-dir=${dataDir}`] })
        running.push(app)
        const page = await app.firstWindow()
        await page.waitForLoadState('domcontentloaded')
        return { app, page }
      },
      async configure(page) {
        const result = await page.evaluate(
          (owner) =>
            window.misk.setup.complete({
              boutique: {
                name: 'Misk Fragrance (démo)', phone: '71 000 000', address: '12 rue des Orangers, Tunis', email: '',
                taxId: '', currency: 'TND', language: 'fr', logoId: null
              },
              admin: { fullName: 'Amira Démo', ...owner },
              preferences: {
                dateFormat: 'dd/MM/yyyy', receiptWidth: '80mm', receiptHeader: '', receiptFooter: '',
                autoBackup: 'daily', lowStockDefault: 5
              }
            }),
          OWNER
        )
        if (!result.ok) throw new Error(result.error.message)
        await page.reload()
        return result.data.recoveryCode
      }
    })
    for (const app of running) await app.close().catch(() => undefined)
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 })
  }
})

export async function login(page: Page, username = OWNER.username, password = OWNER.password): Promise<void> {
  await page.getByLabel("Nom d'utilisateur").fill(username)
  await page.getByLabel('Mot de passe', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
}

export const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `test-results/screens/${name}.png`, animations: 'disabled' })

export { expect } from '@playwright/test'
