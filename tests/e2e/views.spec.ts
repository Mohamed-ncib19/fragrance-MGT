import type { Page } from '@playwright/test'
import { expect, go, login, menu, nbsp, shot, stockShop, test, watchErrors } from './launch'

/** Demonstration customers, through the same bridge as the screens. */
const addCustomers = (page: Page, people: [string, string][]) => page.evaluate(async (list) => {
  for (const [fullName, phone] of list) {
    const saved = await window.misk.customers.save({ fullName, phone, email: '', notes: '' })
    if (!saved.ok) throw new Error(saved.error.message)
  }
}, people)

test('the shop at a glance, with what is left of each perfume', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet', 'Floral Dream', 'Amber Touch', 'Royal Oud', 'Pure Rose'])
  const card = (name: string) => page.getByRole('listitem', { name, exact: true })
  const correct = async (name: string, ml: string): Promise<void> => {
    await page.getByRole('button', { name: `Changer le stock de ${name}` }).click()
    await page.getByRole('dialog').getByText('Corriger', { exact: true }).click()
    await page.getByLabel(/Combien en avez-vous vraiment/).fill(ml)
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  await go(page, 'Boutique')
  await expect(card('Musk Velvet')).toContainText(nbsp('1_000_ml'))
  await expect(card('Musk Velvet')).toContainText('En stock')
  await expect(card('Musk Velvet')).toContainText(nbsp('30_ml33 flacons45,000_DT'))
  await expect(page.getByRole('group', { name: 'Stock' })).toHaveCount(0)

  // Enough for one small bottle, then for none.
  await correct('Floral Dream', '40')
  await expect(card('Floral Dream')).toContainText('Stock faible')
  await expect(card('Floral Dream')).toContainText(nbsp('30_ml1 flacon50,000_DT'))
  await expect(card('Floral Dream')).toContainText(nbsp('50_mlÉpuisé'))
  await correct('Pure Rose', '0')
  await expect(card('Pure Rose')).toContainText(nbsp('0_mlÉpuisé'))
  await shot(page, '100-boutique')

  await page.getByRole('button', { name: 'Stock faible (1)' }).click()
  await expect(page.getByRole('listitem', { name: /Dream|Musk|Rose|Oud|Amber/ })).toHaveCount(1)
  // Refilled, it leaves the filter, which goes with it.
  await correct('Floral Dream', '900')
  await expect(page.getByRole('button', { name: /^Stock faible/ })).toHaveCount(0)
  await expect(card('Musk Velvet')).toBeVisible()
  await page.getByLabel('Rechercher un parfum').fill('oud')
  await expect(card('Royal Oud')).toBeVisible()
  await expect(card('Musk Velvet')).toHaveCount(0)

  await page.getByLabel('Rechercher un parfum').fill('')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(960, 640))
  await shot(page, '101-boutique-small')
  expect(errors).toEqual([])
})

test('from one customer to the next without losing the list', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await expect(menu(page)).toBeVisible()
  const people = Array.from({ length: 30 }, (_, i): [string, string] => [`Client Démo ${String(i + 1).padStart(2, '0')}`, `98 000 0${String(i + 1).padStart(2, '0')}`])
  await addCustomers(page, [['Sarah Démo', '98 123 456'], ['Ahmed Démo', '97 654 321'], ...people])
  await page.reload()
  await go(page, 'Clients')
  const card = page.getByRole('region', { name: 'Fiche du client' })
  const list = page.getByRole('region', { name: 'Liste des clients' })
  const person = (name: string) => list.getByRole('link', { name: new RegExp(name) })

  await test.step('typing a name opens the person', async () => {
    await page.getByLabel('Rechercher un client').fill('sarah')
    await expect(card.getByRole('heading', { name: 'Sarah Démo' })).toBeVisible()
    await page.getByLabel('Rechercher un client').fill('97 654')
    await expect(card.getByRole('heading', { name: 'Ahmed Démo' })).toBeVisible()
  })

  await test.step('the shop decides who is VIP', async () => {
    await expect(card.getByText('VIP', { exact: true })).toHaveCount(0)
    await card.getByRole('button', { name: 'Modifier' }).click()
    await page.getByRole('switch', { name: 'Client VIP' }).click()
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(card.getByText('VIP', { exact: true })).toBeVisible()
    await expect(person('Ahmed Démo')).toContainText('VIP')
  })

  await test.step('the list stays where it was', async () => {
    await page.getByLabel('Rechercher un client').fill('client')
    await expect(list.getByRole('link')).toHaveCount(30)
    await person('Client Démo 28').click()
    await expect(card.getByRole('heading', { name: 'Client Démo 28' })).toBeVisible()
    await expect(page.getByLabel('Rechercher un client')).toHaveValue('client')
    await expect(person('Client Démo 28')).toBeInViewport({ ratio: 1 })
    await expect(person('Client Démo 28')).toHaveAttribute('aria-current', 'page')
    await person('Client Démo 27').click()
    await expect(card.getByRole('heading', { name: 'Client Démo 27' })).toBeVisible()
    await expect(person('Client Démo 27')).toBeInViewport({ ratio: 1 })
    await shot(page, '102-customers-many')
  })

  await test.step('an address leads to the person, wherever they are in the list', async () => {
    await go(page, 'Accueil')
    await page.evaluate(() => {
      location.hash = '#/clients/30'
    })
    const name = (await card.getByRole('heading', { level: 2 }).textContent())!
    await expect(person(name)).toBeInViewport({ ratio: 1 })
  })

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(960, 640))
  await shot(page, '103-customers-small')
  expect(errors).toEqual([])
})
