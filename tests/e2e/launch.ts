import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { _electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test'
import type { MiskApi } from '../../src/shared/ipc/contract'

declare global {
  interface Window {
    misk: MiskApi
  }
}

export const OWNER = { username: 'amira', password: 'jasmin-de-nuit' }

export interface Boutique {
  dataDir: string
  /** The guide of the first sign-in is skipped as soon as it shows, unless asked for. */
  open(options?: { guide?: 'keep' }): Promise<{ app: ElectronApplication; page: Page }>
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
      async open({ guide } = {}) {
        const app = await _electron.launch({ args: ['.', `--user-data-dir=${dataDir}`] })
        running.push(app)
        const page = await app.firstWindow()
        await page.waitForLoadState('domcontentloaded')
        if (guide !== 'keep') await page.addLocatorHandler(page.getByRole('button', { name: 'Passer la visite' }), (skip) => skip.click())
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

export const watchErrors = (page: Page): string[] => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  return errors
}
export const menu = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const TABS = ['Général', 'Fonctions', 'Utilisateurs', 'Rôles et droits', 'Sauvegardes', "Journal d'activité", 'Application']
/** By the menu, then by the tab for what lives under "Réglages". */
export async function go(page: Page, name: string): Promise<void> {
  if (!TABS.includes(name)) return menu(page).getByRole('link', { name, exact: true }).click()
  await menu(page).getByRole('link', { name: 'Réglages' }).click()
  await page.getByRole('navigation', { name: 'Réglages' }).getByRole('link', { name, exact: true }).click()
}
export const nbsp = (text: string): string => text.replaceAll('_', '\u00a0')

/** Demonstration catalogue, through the same bridge as the screens. */
export async function stockShop(page: Page, names: string[], ml = 1000): Promise<void> {
  await expect(menu(page)).toBeVisible()
  const failure = await page.evaluate(
    async ({ names, ml }) => {
      const get = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
        if (!result.ok) throw new Error(result.error.message)
        return result.data
      }
      try {
        const sizes = get(await window.misk.sizes.list())
        const size = (volume: number): number => sizes.find((s) => s.volumeMilli === volume * 1000)!.id
        for (const [i, name] of names.entries()) {
          get(await window.misk.products.save({
            name, code: '', brand: 'Misk', category: i % 2 ? 'Floral' : 'Oriental', description: '', imageId: null, loyaltyEligible: true,
            thresholdMilli: 200_000, prices: [{ sizeId: size(30), priceMillimes: 45_000 + i * 5000 }, { sizeId: size(50), priceMillimes: 70_000 + i * 5000 }]
          }))
        }
        const items = get(await window.misk.stock.items())
        const now = new Date()
        const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
        get(await window.misk.stock.receive({
          clientRef: crypto.randomUUID(), type: 'initial', supplierId: null, reference: '', date,
          lines: items.filter((i) => names.includes(i.name)).map((i) => ({ itemId: i.id, quantityMilli: ml * 1000, costMillimes: null }))
        }))
        return null
      } catch (error) {
        return String(error)
      }
    },
    { names, ml }
  )
  expect(failure).toBeNull()
  await page.reload()
}

export const stubPrint = (page: Page) => page.evaluate(() => {
  const target = window as unknown as { printed: string[]; print: () => void }
  target.printed = []
  target.print = () => void target.printed.push(document.querySelector('.print-root')?.textContent ?? '')
})

export { expect }
