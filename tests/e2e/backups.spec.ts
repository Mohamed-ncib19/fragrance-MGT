import fs from 'node:fs'
import path from 'node:path'
import type { ElectronApplication, Page } from '@playwright/test'
import { expect, go, login, menu, shot, stockShop, test, watchErrors, OWNER } from './launch'

const choose = (app: ElectronApplication, chosen: string) => app.evaluate(({ dialog }, file) => {
  dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] })
}, chosen)

const sellOne = (page: Page) => page.evaluate(async () => {
  const catalog = await window.misk.sales.catalog()
  if (!catalog.ok) throw new Error(catalog.error.message)
  const products = await window.misk.products.list()
  if (!products.ok) throw new Error(products.error.message)
  const cart = {
    customerId: null, discount: null,
    lines: [{ variantId: products.data[0]!.prices[0]!.variantId, quantity: 1, discount: null, rewardRuleId: null }]
  }
  const quote = await window.misk.sales.quote(cart)
  if (!quote.ok) throw new Error(quote.error.message)
  const sale = await window.misk.sales.create({ ...cart, clientRef: crypto.randomUUID(), expectedTotal: quote.data.total, receivedMillimes: null })
  if (!sale.ok) throw new Error(sale.error.message)
})
const saleCount = (page: Page) => page.evaluate(async () => {
  const sales = await window.misk.sales.list({})
  return sales.ok ? sales.data.entries.length : -1
})

test('save outside the computer, then go back in time', async ({ boutique }) => {
  const outside = path.join(boutique.dataDir, '..', `${path.basename(boutique.dataDir)}-OneDrive`)
  fs.mkdirSync(outside)
  try {
    const { app, page } = await boutique.open()
    const errors = watchErrors(page)
    await boutique.configure(page)
    await login(page)
    await stockShop(page, ['Musk Velvet', 'Royal Oud'])
    await sellOne(page)

    await go(page, 'Sauvegardes')
    await expect(page.getByRole('heading', { name: 'Aucune copie en dehors de cet ordinateur' })).toBeVisible()
    await shot(page, '80-backups-empty')

    await choose(app, outside)
    await page.getByRole('button', { name: 'Choisir un dossier' }).click()
    await expect(page.getByRole('heading', { name: 'Vos données ont une copie ailleurs' })).toBeVisible()
    await expect(page.getByText('Accessible', { exact: true })).toBeVisible()
    expect(fs.readdirSync(outside)).toEqual([expect.stringMatching(/^Misk auto .*\.miskbackup$/)])
    await expect(page.getByRole('row')).toHaveCount(3)

    const file = path.join(outside, 'Ma copie.miskbackup')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath })
    }, file)
    await page.getByRole('button', { name: 'Sauvegarder maintenant' }).click()
    await expect(page.getByText('Sauvegarde créée et vérifiée')).toBeVisible()
    expect(fs.statSync(file).size).toBeGreaterThan(1000)
    await shot(page, '81-backups')

    await sellOne(page)
    expect(await saleCount(page)).toBe(2)
    await page.getByRole('row').filter({ hasText: 'Manuelle' }).getByRole('button', { name: 'Restaurer' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText("1 vente n'est pas dans cette sauvegarde et disparaîtra.")
    await expect(dialog).toContainText('2 parfums')
    await shot(page, '82-restore')
    await dialog.getByLabel('Votre mot de passe actuel').fill('faux')
    await dialog.getByRole('button', { name: 'Restaurer' }).click()
    await expect(dialog.getByText('Mot de passe incorrect')).toBeVisible()
    await dialog.getByLabel('Votre mot de passe actuel').fill(OWNER.password)
    await dialog.getByRole('button', { name: 'Restaurer' }).click()

    await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible()
    await login(page)
    await expect(menu(page)).toBeVisible()
    expect(await saleCount(page)).toBe(1)
    await go(page, 'Sauvegardes')
    await expect(page.getByRole('row').filter({ hasText: 'Avant une restauration' })).toHaveCount(1)
    await go(page, "Journal d'activité")
    await expect(page.getByRole('row').filter({ hasText: 'Données restaurées' })).toHaveCount(1)

    fs.renameSync(outside, `${outside}-debranchee`)
    await go(page, 'Sauvegardes')
    await expect(page.getByText('Non connecté')).toBeVisible()
    fs.renameSync(`${outside}-debranchee`, outside)
    expect(errors).toEqual([])
  } finally {
    fs.rmSync(outside, { recursive: true, force: true })
  }
})

test('a damaged database, then a new computer, start again from a backup', async ({ boutique }) => {
  const file = path.join(boutique.dataDir, '..', `${path.basename(boutique.dataDir)}.miskbackup`)
  try {
    const first = await boutique.open()
    await boutique.configure(first.page)
    await login(first.page)
    await stockShop(first.page, ['Musk Velvet'])
    await sellOne(first.page)
    await first.app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath })
    }, file)
    expect(await first.page.evaluate(() => window.misk.backups.create())).toMatchObject({ ok: true })
    await first.app.close()

    fs.writeFileSync(path.join(boutique.dataDir, 'data', 'misk.sqlite'), 'illisible'.repeat(2000))
    const second = await boutique.open()
    await expect(second.page.getByRole('heading', { name: 'La base de données est endommagée' })).toBeVisible()
    await choose(second.app, file)
    await second.page.getByRole('button', { name: 'Choisir une sauvegarde' }).click()
    await expect(second.page.getByRole('dialog')).toContainText('1 parfum, 0 client, 1 vente')
    await shot(second.page, '83-recovery-restore')
    await second.page.getByRole('dialog').getByRole('button', { name: 'Restaurer' }).click()
    await login(second.page)
    await expect(menu(second.page)).toBeVisible()
    expect(await saleCount(second.page)).toBe(1)
    await second.app.close()

    for (const name of ['data', 'attachments', 'backups', 'temp']) fs.rmSync(path.join(boutique.dataDir, name), { recursive: true, force: true })
    const third = await boutique.open()
    await expect(third.page.getByRole('heading', { name: 'Vous avez déjà une sauvegarde ?' })).toBeVisible()
    await shot(third.page, '84-setup-restore')
    await choose(third.app, file)
    await third.page.getByRole('button', { name: 'Choisir une sauvegarde' }).click()
    await third.page.getByRole('dialog').getByRole('button', { name: 'Restaurer' }).click()
    await login(third.page)
    await expect(menu(third.page)).toBeVisible()
    expect(await saleCount(third.page)).toBe(1)
  } finally {
    fs.rmSync(file, { force: true })
  }
})
