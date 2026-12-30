import type { Page } from '@playwright/test'
import { expect, go, login, menu, shot, stockShop, test, watchErrors } from './launch'

const SCREENS = [
  'Accueil', 'Nouvelle vente', 'Ventes passées', 'Caisse', 'Boutique', 'Parfums et stock', 'Fournitures', 'Clients', 'Fidélité', 'Finances', 'Rapports', 'Général', 'Fonctions',
  'Utilisateurs', 'Rôles et droits', 'Sauvegardes', "Journal d'activité", 'Application'
]

/** How far the window itself can scroll. Only the inside of a screen may. */
const overflow = (page: Page) => page.evaluate(() => {
  const { scrollHeight, clientHeight, scrollWidth, clientWidth } = document.documentElement
  return [scrollHeight - clientHeight, scrollWidth - clientWidth]
})

/** Parts of a screen that scroll sideways. Only a table with too many columns may. */
const sideways = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('main, main *')]
    .filter((element) => element.scrollWidth > element.clientWidth && /auto|scroll/.test(getComputedStyle(element).overflowX) && !element.matches('[data-slot=table-container]'))
    .map((element) => `${element.tagName.toLowerCase()} ${element.getAttribute('aria-label') ?? element.className.slice(0, 60)}`))

/** A customer with one long sale, through the same bridge as the screens. */
const sellMany = (page: Page) => page.evaluate(async () => {
  const get = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
    if (!result.ok) throw new Error(result.error.message)
    return result.data
  }
  const customer = get(await window.misk.customers.save({ fullName: 'Marie-Antoinette Démonstration-Exemple', phone: '98 123 456', email: '', notes: '' }))
  const products = get(await window.misk.products.list())
  const cart = { customerId: customer.id, discount: null, lines: products.map((p) => ({ variantId: p.prices[0]!.variantId, quantity: 2, discount: null, rewardRuleId: null })) }
  const quote = get(await window.misk.sales.quote(cart))
  get(await window.misk.sales.create({ ...cart, clientRef: crypto.randomUUID(), expectedTotal: quote.total, receivedMillimes: null }))
})

test('no screen can push the menu out of the window', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet', 'Floral Dream', 'Amber Touch', 'Royal Oud', 'Pure Rose', 'Ocean Breeze'])
  await sellMany(page)
  await page.reload()
  const found: string[] = []
  for (const [width, height] of [[1280, 780], [960, 640]] as const) {
    await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(...size), [width, height] as [number, number])
    for (const name of SCREENS) {
      await go(page, name)
      await expect(page.locator('main h1').first()).toBeVisible()
      await expect(page.locator('main [data-slot=skeleton]')).toHaveCount(0)
      const [down, across] = await overflow(page)
      if (down! > 0 || across! > 0) found.push(`${name} ${width}×${height}: ${down} px down, ${across} px across`)
      for (const part of await sideways(page)) found.push(`${name} ${width}×${height}: ${part}`)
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

test('the menu closes to its icons, and stays as it was left', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  const resize = (width: number, height: number) =>
    app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(...size), [width, height] as [number, number])
  const width = () => menu(page).evaluate((element) => Math.round(element.getBoundingClientRect().width))
  const close = page.getByRole('button', { name: 'Réduire le menu' })
  const open = page.getByRole('button', { name: 'Ouvrir le menu' })
  const icon = () => menu(page).getByRole('link', { name: 'Clients', exact: true }).locator('svg').evaluate((element) => Math.round(element.getBoundingClientRect().x))
  await resize(1366, 700)

  await test.step('closed, only the icons are left, where they were', async () => {
    await expect.poll(width).toBe(240)
    const before = await icon()
    await close.click()
    await expect.poll(width).toBe(68)
    await shot(page, '110-menu-closed')
    await menu(page).getByRole('link', { name: 'Clients', exact: true }).hover()
    await expect(page.getByRole('tooltip', { name: 'Clients' })).toBeVisible()
    expect(await icon()).toBe(before)
    await go(page, 'Clients')
    await expect(page.getByRole('heading', { name: 'Clients', level: 1 })).toBeVisible()
  })

  await test.step('it is found closed after a restart of the screen', async () => {
    await page.reload()
    await expect(open).toBeVisible()
    await expect.poll(width).toBe(68)
    await page.keyboard.press('Control+b')
    await expect.poll(width).toBe(240)
  })

  await test.step('in a small window it opens over the screen, then steps aside', async () => {
    await resize(960, 640)
    await expect.poll(width).toBe(68)
    const screen = () => page.locator('main').evaluate((element) => Math.round(element.getBoundingClientRect().x))
    const before = await screen()
    await open.click()
    await expect.poll(width).toBe(240)
    expect(await screen()).toBe(before)
    // The knob goes with the edge of the menu, away from the name of the boutique.
    await expect.poll(() => close.evaluate((element) => Math.round(element.getBoundingClientRect().x))).toBeGreaterThan(220)
    await shot(page, '111-menu-over')
    await page.keyboard.press('Escape')
    await expect.poll(width).toBe(68)
    await open.click()
    await go(page, 'Fidélité')
    await expect(page.getByRole('heading', { name: 'Fidélité', level: 1 })).toBeVisible()
    await expect.poll(width).toBe(68)
  })

  await resize(1366, 700)
  await expect.poll(width, 'a wide window has the menu open again').toBe(240)
  expect(errors).toEqual([])
})

test('the whole menu and the save button are on the screen of an ordinary laptop', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  await boutique.configure(page)
  await login(page)
  const resize = (width: number, height: number) =>
    app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(...size), [width, height] as [number, number])

  // 1366×768 less the title and task bars, then the smallest window in both widths.
  for (const [width, height] of [[1366, 690], [1100, 640], [960, 640]] as const) {
    await resize(width, height)
    for (const link of await menu(page).getByRole('link').all()) await expect(link, `${width}×${height}`).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeInViewport({ ratio: 1 })
  }

  await resize(1366, 690)
  // The settings can be saved from anywhere on their long page.
  await go(page, 'Général')
  await expect(page.getByRole('button', { name: 'Enregistrer les paramètres' })).toBeInViewport({ ratio: 1 })
})
