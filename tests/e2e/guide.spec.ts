import type { Page } from '@playwright/test'
import { expect, go, login, menu, shot, stockShop, test, watchErrors } from './launch'

const guide = (page: Page) => page.getByRole('dialog')
const next = (page: Page) => guide(page).getByRole('button', { name: 'Suivant' }).click()

/** What the light surrounds, once it has stopped moving. */
async function lit(page: Page, target: string): Promise<void> {
  await expect.poll(() => page.evaluate((name) => {
    const light = document.querySelector('[data-testid=guide-light]')!.getBoundingClientRect()
    const part = document.querySelector(`[data-guide="${name}"]`)?.getBoundingClientRect()
    if (!part) return 'missing'
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 2
    const isAround = near(light.left, Math.max(6, part.left - 6)) && near(light.top, Math.max(6, part.top - 6)) &&
      near(light.right, Math.min(innerWidth - 6, part.right + 6)) && near(light.bottom, Math.min(innerHeight - 6, part.bottom + 6))
    return isAround ? 'lit' : JSON.stringify([light, part])
  }, target)).toBe('lit')
  await expect(guide(page)).toBeInViewport({ ratio: 1 })
}

test('the first sign-in opens a guide that shows the real screens', async ({ boutique }) => {
  const { app, page } = await boutique.open({ guide: 'keep' })
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await expect(guide(page)).toContainText('Bienvenue, Amira')
  await shot(page, '60-guide-welcome')
  await guide(page).getByRole('button', { name: 'Commencer' }).click()

  const steps = [
    ['menu', 'Tout part de ce menu'], ['add-perfume', 'Commencez par vos parfums'], ['stock-actions', 'Quand le stock change'],
    ['catalogue', 'Pour vendre, cliquez sur un volume'], ['cart', 'Puis encaissez'], ['cash', 'La caisse, matin et soir'],
    ['finance-result', 'Ce que vous gagnez'], ['settings', 'Les réglages, une fois pour toutes'], ['next-step', 'À vous de jouer']
  ] as const
  for (const [index, [target, title]] of steps.entries()) {
    await expect(guide(page)).toContainText(title)
    await expect(guide(page)).toContainText(`${index + 1} sur ${steps.length}`)
    await lit(page, target)
    await shot(page, `61-guide-${index + 1}`)
    // What is behind cannot be used by mistake.
    if (index === 1) {
      const button = (await page.locator('[data-guide=add-perfume]').boundingBox())!
      await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2)
      await expect(page.getByLabel('Nom du parfum')).toHaveCount(0)
      await page.keyboard.press('ArrowLeft')
      await expect(guide(page)).toContainText(steps[0][1])
      await page.keyboard.press('ArrowRight')
      await expect(guide(page)).toContainText(title)
    }
    if (index < steps.length - 1) await next(page)
  }
  await guide(page).getByRole('button', { name: 'Terminer' }).click()
  await expect(guide(page)).toHaveCount(0)

  // Once only, even after closing the application.
  await expect.poll(async () => page.evaluate(async () => {
    const me = await window.misk.auth.me()
    return me.ok && me.data?.guideSeen
  })).toBe(true)
  await app.close()
  const again = await boutique.open({ guide: 'keep' })
  await login(again.page)
  await expect(again.page.getByRole('heading', { name: 'Bonjour Amira' })).toBeVisible()
  await expect(guide(again.page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the guide can be skipped, seen again, and explains the screen in front', async ({ boutique }) => {
  const { app, page } = await boutique.open({ guide: 'keep' })
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await guide(page).getByRole('button', { name: 'Commencer' }).click()
  await next(page)
  await lit(page, 'add-perfume')
  await guide(page).getByRole('button', { name: 'Passer la visite' }).click()
  await expect(page.getByRole('heading', { name: 'Bonjour Amira' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Bonjour Amira' })).toBeVisible()
  await expect(guide(page)).toHaveCount(0)

  await stockShop(page, ['Musk Velvet', 'Floral Dream'])
  await go(page, 'Stock')
  const help = menu(page).getByRole('button', { name: 'Aide' })
  await help.click()
  await shot(page, '62-help')
  await page.getByRole('menuitem', { name: 'Expliquer cet écran' }).click()
  await expect(guide(page)).toContainText('1 sur 3')
  await next(page)
  await next(page)
  await lit(page, 'stock-row')
  await shot(page, '63-guide-screen')
  await page.keyboard.press('Escape')
  await expect(guide(page)).toHaveCount(0)
  // Escape gives the screen back, still usable.
  await page.getByRole('button', { name: 'Compter Musk Velvet' }).click()
  await expect(page.getByLabel('Quantité comptée')).toBeVisible()
  await page.getByRole('button', { name: 'Annuler' }).click()

  // The whole visit again, on the smallest window: every message stays readable.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(960, 640))
  for (const name of ['Nouvelle vente', 'Accueil', 'Rapports', 'Réglages']) {
    await expect(menu(page).getByRole('link', { name, exact: true })).toBeInViewport({ ratio: 1 })
  }
  await help.click()
  await page.getByRole('menuitem', { name: "Visite de l'application" }).click()
  await guide(page).getByRole('button', { name: 'Commencer' }).click()
  for (const target of ['menu', 'add-perfume', 'stock-actions', 'catalogue', 'cart', 'cash', 'finance-result', 'settings']) {
    await lit(page, target)
    if (target === 'cart') await shot(page, '64-guide-small')
    await next(page)
  }
  await guide(page).getByRole('button', { name: 'Terminer' }).click()
  expect(errors).toEqual([])
})

test('a seller is only shown what a seller does', async ({ boutique }) => {
  const { page } = await boutique.open({ guide: 'keep' })
  await boutique.configure(page)
  await page.evaluate(async (owner) => {
    await window.misk.auth.login(owner)
    const roles = await window.misk.roles.list()
    if (!roles.ok) throw new Error('roles')
    const roleId = roles.data.find((r) => r.name === 'Vendeur')!.id
    await window.misk.users.create({ fullName: 'Sami Démo', username: 'sami', roleId, password: 'provisoire-1', overrides: [] })
    await window.misk.auth.logout()
    await window.misk.auth.login({ username: 'sami', password: 'provisoire-1' })
    await window.misk.auth.changePassword({ currentPassword: 'provisoire-1', newPassword: 'definitif-2' })
  }, { username: 'amira', password: 'jasmin-de-nuit' })
  await page.reload()
  await guide(page).getByRole('button', { name: 'Commencer' }).click()
  for (const title of ['Tout part de ce menu', 'Pour vendre', 'Puis encaissez', 'La caisse, matin et soir']) {
    await expect(guide(page)).toContainText(title)
    await expect(guide(page)).not.toContainText(/écart|bénéfice/i)
    await next(page)
  }
  await expect(guide(page)).toContainText('À vous de jouer')
  await lit(page, 'help')
})
