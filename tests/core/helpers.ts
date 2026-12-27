import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach } from 'vitest'
import { Application, type Desktop } from '@core/app/application'
import { silentLogger } from '@core/app/logger'
import { appPaths, type AppPaths } from '@core/app/paths'
import type { UpdateSource } from '@core/app/updates'
import type { Channel, InputOf, OutputOf } from '@shared/ipc/contract'
import type { PermissionKey } from '@shared/permissions'
import type { Discount } from '@shared/pricing'
import type { AppErrorShape, Result } from '@shared/result'
import type { Settings, SetupInput } from '@shared/schemas'
import type { AvailableUpdate, ListedRule, LoyaltyRule, ProductSummary } from '@shared/types'

export const MIGRATIONS = path.resolve('drizzle')
export const OWNER = { username: 'amira', password: 'jasmin-de-nuit' }
export const WINDOW = 1

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})

export function tempPaths(): AppPaths {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'misk-test-'))
  cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }))
  return appPaths(root, MIGRATIONS)
}

export interface TestApp {
  app: Application
  paths: AppPaths
  clock: { now: Date; advance(ms: number): void }
  /** Stands for GitHub and for the installer. */
  releases: {
    latest: AvailableUpdate | null
    /** Thrown by the step of that name. */
    failure: { check?: Error; download?: Error; install?: Error }
    /** Set to keep a step waiting. */
    wait: { check?: Promise<void>; download?: Promise<void> }
    downloads: string[]
    installs: number
  }
  desktop: { image: string | null; opened: string[]; saveTo: string | null; html: string; backup: string | null; folder: string | null; shown: string[]; whatsapp: string[]; browser: boolean }
}

export function openApp(paths: AppPaths = tempPaths(), at = new Date(2026, 11, 24, 10, 0), version = '1.0.0'): TestApp {
  const clock = {
    now: at,
    advance(ms: number) {
      this.now = new Date(this.now.getTime() + ms)
    }
  }
  const state: TestApp['desktop'] = { image: null, opened: [], saveTo: null, html: '', backup: null, folder: null, shown: [], whatsapp: [], browser: true }
  const desktop: Desktop = {
    pickImage: async () => state.image,
    openFolder: async (folder) => void state.opened.push(folder),
    openFile: async (file) => void state.opened.push(file),
    pickSave: async () => state.saveTo,
    pickBackup: async () => state.backup,
    pickFolder: async () => state.folder,
    showFile: (file) => void state.shown.push(file),
    openWhatsApp: async (number) => {
      if (!state.browser) throw new Error('No browser')
      state.whatsapp.push(number)
    },
    renderPdf: async (html) => {
      state.html = html
      return Buffer.from('%PDF-test')
    }
  }
  const releases: TestApp['releases'] = { latest: null, failure: {}, wait: {}, downloads: [], installs: 0 }
  const updates: UpdateSource = {
    async check() {
      await releases.wait.check
      if (releases.failure.check) throw releases.failure.check
      return releases.latest
    },
    async download(onProgress) {
      const { version } = releases.latest!
      onProgress(41.7)
      await releases.wait.download
      if (releases.failure.download) throw releases.failure.download
      releases.downloads.push(version)
    },
    install() {
      if (releases.failure.install) throw releases.failure.install
      releases.installs++
    }
  }
  const app = new Application({
    paths, desktop, updates, version, logger: silentLogger, now: () => clock.now,
    // Cheap on purpose: the real cost is covered in password.test.ts.
    passwordCost: { N: 16, r: 1, p: 1 }
  })
  cleanups.push(() => app.close())
  return { app, paths, clock, releases, desktop: state }
}

/** Demonstration data, no real customer or business. */
export const setupInput = (): SetupInput => ({
  boutique: {
    name: 'Misk Fragrance (démo)', phone: '71 000 000', address: '12 rue des Orangers, Tunis', email: '',
    taxId: '', currency: 'TND', language: 'fr', logoId: null
  },
  admin: { fullName: 'Amira Démo', username: OWNER.username, password: OWNER.password },
  preferences: {
    dateFormat: 'dd/MM/yyyy', receiptWidth: '80mm', receiptHeader: '', receiptFooter: 'Merci de votre visite',
    autoBackup: 'daily', lowStockDefault: 5
  }
})

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

export async function configuredApp(): Promise<TestApp & { recoveryCode: string }> {
  const test = openApp()
  const { recoveryCode } = unwrap(await test.app.dispatch('setup.complete', setupInput(), WINDOW))
  return { ...test, recoveryCode }
}

export async function signedInApp(): Promise<TestApp & { recoveryCode: string }> {
  const test = await configuredApp()
  unwrap(await test.app.dispatch('auth.login', OWNER, WINDOW))
  return test
}

/** Creates a role and a user holding exactly these permissions, signed in on `windowId`. */
export async function employee(
  { app }: TestApp,
  username: string,
  permissions: PermissionKey[],
  windowId: number
): Promise<{ id: number; roleId: number }> {
  const role = unwrap(
    await app.dispatch('roles.create', { name: `Rôle ${username}`, description: '', permissions }, WINDOW)
  )
  const user = unwrap(
    await app.dispatch(
      'users.create',
      { fullName: `Employé ${username}`, username, roleId: role.id, password: 'provisoire-1', overrides: [] },
      WINDOW
    )
  )
  unwrap(await app.dispatch('auth.login', { username, password: 'provisoire-1' }, windowId))
  unwrap(
    await app.dispatch(
      'auth.changePassword',
      { currentPassword: 'provisoire-1', newPassword: 'definitif-2' },
      windowId
    )
  )
  return { id: user.id, roleId: role.id }
}

let refs = 0
/** A new form reference, as the window makes one per form. */
export const ref = (): string => `00000000-0000-4000-8000-${String(++refs).padStart(12, '0')}`

export const ML = 1000
export const DT = 1000

/** Demonstration boutique: perfumes at 45 DT (30 ml) and 70 DT (50 ml), with stock. */
export async function shop(names = ['Musk Velvet', 'Floral Dream', 'Amber Touch', 'Royal Oud', 'Pure Rose'], stock = 1000 * ML) {
  const test = await signedInApp()
  const run = async <C extends Channel>(channel: C, input: InputOf<C>, windowId = WINDOW): Promise<OutputOf<C>> =>
    unwrap(await test.app.dispatch(channel, input, windowId))
  const refused = async <C extends Channel>(channel: C, input: InputOf<C>, windowId = WINDOW): Promise<AppErrorShape> => {
    const result = await test.app.dispatch(channel, input, windowId)
    if (result.ok) throw new Error(`${channel} should have been refused`)
    return result.error
  }
  const sizes = await run('sizes.list', undefined)
  const size = (ml: number): number => sizes.find((s) => s.volumeMilli === ml * ML)!.id
  const products: ProductSummary[] = []
  for (const name of names) {
    products.push(
      await run('products.save', {
        name, code: '', brand: 'Misk', category: 'Démo', description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null,
        prices: [{ sizeId: size(30), priceMillimes: 45 * DT }, { sizeId: size(50), priceMillimes: 70 * DT }]
      })
    )
  }
  const items = await run('stock.items', undefined)
  const itemOf = (productId: number): number => items.find((i) => i.productId === productId)!.id
  if (stock > 0 && names.length > 0) {
    await run('stock.receive', {
      clientRef: ref(), type: 'initial', supplierId: null, reference: '', date: '2026-12-24',
      lines: products.map((p) => ({ itemId: itemOf(p.id), quantityMilli: stock, costMillimes: null }))
    })
  }
  const variant = (index: number, ml = 30): number => products[index]!.prices.find((p) => p.volumeMilli === ml * ML)!.variantId
  const quantity = async (itemId: number): Promise<number> =>
    (await run('stock.items', undefined)).find((i) => i.id === itemId)!.quantityMilli

  type Lines = { variantId: number; quantity?: number; discount?: Discount; rewardRuleId?: number }[]
  const cart = (lines: Lines, customerId: number | null = null, discount: Discount | null = null) => ({
    customerId, discount,
    lines: lines.map((l) => ({ quantity: 1, discount: null, rewardRuleId: null, ...l }))
  })
  /** Quotes then records, as the point of sale does. */
  const sell = async (lines: Lines, customerId: number | null = null, discount: Discount | null = null, windowId = WINDOW) => {
    const content = cart(lines, customerId, discount)
    const quote = await run('sales.quote', content, windowId)
    return run('sales.create', { ...content, clientRef: ref(), expectedTotal: quote.total, receivedMillimes: null }, windowId)
  }
  const customer = async (fullName = 'Cliente Démo', phone = '') =>
    (await run('customers.save', { fullName, phone, email: '', notes: '' })).id
  const setRules = async (rules: Partial<Settings>) => {
    const { logo: _logo, ...settings } = await run('settings.get', undefined)
    await run('settings.update', { ...settings, ...rules })
  }
  /** "4 different perfumes, the 5th free", activated by the administrator. */
  const activateLoyalty = async (changes: Partial<LoyaltyRule> = {}): Promise<LoyaltyRule> => {
    const [{ categoryName: _name, productNames: _names, perfumesForSale: _n, ...rule }] = (await run('loyalty.rules', undefined)) as [ListedRule]
    return run('loyalty.saveRule', { ...rule, rewardLimit: 'any', isActive: true, ...changes })
  }
  return { ...test, run, refused, products, size, itemOf, variant, quantity, cart, sell, customer, setRules, activateLoyalty }
}
export type Shop = Awaited<ReturnType<typeof shop>>

/** Copy of the shipped migrations plus one more, as a future version would have. */
export function withExtraMigration(root: string, sql: string): string {
  const dir = path.join(root, 'migrations')
  fs.cpSync(MIGRATIONS, dir, { recursive: true })
  const journalFile = path.join(dir, 'meta', '_journal.json')
  const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'))
  journal.entries.push({ idx: journal.entries.length, version: '6', when: 4_000_000_000_000, tag: '9999_next', breakpoints: true })
  fs.writeFileSync(journalFile, JSON.stringify(journal))
  fs.writeFileSync(path.join(dir, '9999_next.sql'), sql)
  return dir
}
