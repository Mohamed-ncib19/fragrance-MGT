import type { Page } from '@playwright/test'
import { expect, go, login, menu, nbsp, shot, stockShop, test } from './launch'

const SCREENS = [
  'Accueil', 'Nouvelle vente', 'Ventes passées', 'Caisse', 'Parfums et stock', 'Fournitures', 'Clients', 'Fidélité', 'Finances', 'Rapports', 'Boutique',
  'Utilisateurs', 'Rôles et droits', 'Sauvegardes', "Journal d'activité", 'Application'
]

/** How far the window itself can scroll. Only the inside of a screen may. */
const overflow = (page: Page) => page.evaluate(() => {
  const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement
  return [scrollHeight - clientHeight, scrollWidth - clientWidth]
})

test('no screen can push the menu out of the window', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet', 'Floral Dream', 'Amber Touch', 'Royal Oud', 'Pure Rose', 'Ocean Breeze'])
  const found: string[] = []
  for (const [width, height] of [[1280, 780], [960, 640]] as const) {
    await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(...size), [width, height] as [number, number])
    for (const name of SCREENS) {
      await go(page, name)
      await expect(page.locator('main h1').first()).toBeVisible()
      await expect(page.locator('main [data-slot=skeleton]')).toHaveCount(0)
      const [down, across] = await overflow(page)
      if (down! > 0 || across! > 0) found.push(`${name} ${width}×${height}: ${down} px down, ${across} px across`)
    }
  }
  expect(found).toEqual([])

  // The smallest window still shows the whole of what one comes to do.
  await go(page, 'Parfums et stock')
  await expect(page.getByRole('button', { name: 'Supprimer Musk Velvet' })).toBeInViewport({ ratio: 1 })
  await shot(page, '73-products-small')
  await page.getByRole('button', { name: 'Changer le stock de Musk Velvet' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' })).toBeInViewport({ ratio: 1 })
  await shot(page, '74-stock-small')
  await page.keyboard.press('Escape')
  await expect(menu(page)).toBeInViewport({ ratio: 1 })
})

test('everything one needs is on the screen of an ordinary laptop', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  await boutique.configure(page)
  await login(page)
  const names = ['Musk Velvet', 'Floral Dream', 'Amber Touch', 'Royal Oud', 'Pure Rose', 'Ocean Breeze', 'Vanilla Night', 'Jasmin Blanc']
  await stockShop(page, names)
  const resize = (width: number, height: number) =>
    app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(...size), [width, height] as [number, number])

  // 1366×768 less the title and task bars, then the smallest window in both widths.
  for (const [width, height] of [[1366, 690], [1100, 640], [960, 640]] as const) {
    await resize(width, height)
    for (const link of await menu(page).getByRole('link').all()) await expect(link, `${width}×${height}`).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeInViewport({ ratio: 1 })
  }

  await resize(1366, 690)
  await go(page, 'Nouvelle vente')
  for (const name of names) await expect(page.getByRole('button', { name: nbsp(`Ajouter ${name} 50_ml`) })).toBeInViewport({ ratio: 1 })
  await expect(page.getByLabel('Rechercher un parfum')).toBeFocused()

  // The settings can be saved from anywhere on their long page.
  await go(page, 'Boutique')
  await expect(page.getByRole('button', { name: 'Enregistrer les paramètres' })).toBeInViewport({ ratio: 1 })
})
