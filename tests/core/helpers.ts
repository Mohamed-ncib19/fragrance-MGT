import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach } from 'vitest'
import { Application, type Desktop } from '@core/app/application'
import { silentLogger } from '@core/app/logger'
import { appPaths, type AppPaths } from '@core/app/paths'
import type { PermissionKey } from '@shared/permissions'
import type { Result } from '@shared/result'
import type { SetupInput } from '@shared/schemas'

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
  desktop: { image: string | null; opened: string[] }
}

export function openApp(paths: AppPaths = tempPaths(), at = new Date(2026, 11, 24, 10, 0)): TestApp {
  const clock = {
    now: at,
    advance(ms: number) {
      this.now = new Date(this.now.getTime() + ms)
    }
  }
  const state = { image: null as string | null, opened: [] as string[] }
  const desktop: Desktop = {
    pickImage: async () => state.image,
    openFolder: async (folder) => void state.opened.push(folder)
  }
  const app = new Application({
    paths, desktop, version: '0.0.0-test', logger: silentLogger, now: () => clock.now,
    // Cheap on purpose: the real cost is covered in password.test.ts.
    passwordCost: { N: 16, r: 1, p: 1 }
  })
  cleanups.push(() => app.close())
  return { app, paths, clock, desktop: state }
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
