import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { expect, login, shot, test } from './launch'

test('the page has no privileged access', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  await boutique.configure(page)

  const reach = await page.evaluate(async () => {
    const w = window as unknown as Record<string, unknown>
    const blocked = async (work: () => unknown): Promise<boolean> => {
      try {
        await work()
        return false
      } catch {
        return true
      }
    }
    return {
      node: ['require', 'process', 'module', 'Buffer', 'ipcRenderer', 'electron'].filter((name) => name in w),
      domains: Object.keys(window.misk).sort(),
      // From a timer: the debugger driving this test lifts the policy for its own call.
      evalBlocked: await new Promise((resolve) => setTimeout(() => resolve(blocked(() => new Function('return 1')())))),
      networkBlocked: await blocked(() => fetch('https://example.com')),
      outsideFile: await blocked(() => fetch('misk://app/../main/index.js')),
      frozen: await blocked(() => {
        'use strict'
        ;(window.misk.auth as unknown as Record<string, unknown>)['login'] = () => 'fake'
      })
    }
  })
  expect(reach).toEqual({
    node: [], domains: [
      'app', 'audit', 'auth', 'backups', 'cash', 'customers', 'dashboard', 'expenses', 'finance', 'loyalty', 'products', 'recovery', 'reports', 'roles',
      'sales', 'settings', 'setup', 'sizes', 'stock', 'suppliers', 'updates', 'users'
    ],
    evalBlocked: true, networkBlocked: true, outsideFile: true, frozen: true
  })

  const preferences = await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]!.webContents as unknown as {
      getLastWebPreferences(): Record<string, unknown>
    }
    const { sandbox, contextIsolation, nodeIntegration, webSecurity } = contents.getLastWebPreferences()
    return { sandbox, contextIsolation, nodeIntegration, webSecurity }
  })
  expect(preferences).toEqual({ sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true })

  // Leaving the application page is refused.
  await page.evaluate(() => {
    location.href = 'https://example.com/'
  })
  await page.waitForTimeout(300)
  expect(page.url()).toMatch(/^misk:\/\/app\//)
  expect(app.windows()).toHaveLength(1)
})

test('a seller cannot reach administration, by the menu or by the bridge', async ({ boutique }) => {
  const { page } = await boutique.open()
  await boutique.configure(page)
  await page.evaluate(async (owner) => {
    await window.misk.auth.login(owner)
    const roles = await window.misk.roles.list()
    if (!roles.ok) throw new Error('roles')
    const roleId = roles.data.find((r) => r.name === 'Vendeur')!.id
    await window.misk.users.create({ fullName: 'Sami Démo', username: 'sami', roleId, password: 'provisoire-1', overrides: [] })
    await window.misk.auth.logout()
  }, { username: 'amira', password: 'jasmin-de-nuit' })
  await page.reload()

  await login(page, 'sami', 'provisoire-1')
  await expect(page.getByRole('heading', { name: 'Choisissez votre mot de passe' })).toBeVisible()
  await shot(page, '20-first-password')
  await page.getByLabel('Mot de passe actuel').fill('provisoire-1')
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('definitif-2')
  await page.getByLabel('Confirmer le nouveau mot de passe').fill('definitif-2')
  await page.getByRole('button', { name: 'Changer mon mot de passe' }).click()

  await expect(page.getByRole('heading', { name: 'Bonjour Sami' })).toBeVisible()
  await shot(page, '21-seller-home')
  const menu = page.getByRole('navigation', { name: 'Navigation principale' })
  await expect(menu.getByRole('link')).toHaveText(['Nouvelle vente', 'Accueil', 'Ventes passées', 'Caisse', 'Boutique', 'Parfums et stock', 'Clients', 'Fidélité', /^Mon compte,/])

  await page.evaluate(() => {
    location.hash = '#/utilisateurs'
  })
  await expect(page.getByRole('heading', { name: 'Bonjour Sami' })).toBeVisible()
  const direct = await page.evaluate(async () => [
    await window.misk.users.list(), await window.misk.audit.list({}), await window.misk.users.resetPassword({ id: 1, password: 'pirate-123' })
  ])
  for (const result of direct) expect(result).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } })
})

test('missing data leads to recovery, not to a new setup', async ({ boutique }) => {
  const first = await boutique.open()
  await boutique.configure(first.page)
  await first.app.close()
  const file = path.join(boutique.dataDir, 'data', 'misk.sqlite')
  fs.renameSync(file, `${file}.moved`)

  const { page } = await boutique.open()
  await expect(page.getByRole('heading', { name: 'La base de données est introuvable' })).toBeVisible()
  await shot(page, '30-recovery')
  await expect(page.getByRole('button', { name: 'Créer une base vide' })).toBeDisabled()

  fs.renameSync(`${file}.moved`, file)
  await page.getByRole('button', { name: 'Réessayer' }).click()
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()
})

test('a second start on the same data gives way to the first', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  await expect(page.getByRole('heading', { name: 'Votre boutique' })).toBeVisible()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.minimize())

  const electron = createRequire(import.meta.url)('electron') as unknown as string
  const second = spawn(electron, ['.', `--user-data-dir=${boutique.dataDir}`], { stdio: 'ignore' })
  const [code] = (await once(second, 'exit', { signal: AbortSignal.timeout(20_000) })) as [number]
  expect(code).toBe(0)
  // The first window comes back to the front.
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isMinimized())).toBe(false)
})
