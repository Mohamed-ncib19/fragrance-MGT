import { expect, go, login, menu, nbsp, shot, stockShop, test, watchErrors } from './launch'

test('a customer is deleted, or only put aside', async ({ boutique }) => {
  const { page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet'])
  await page.evaluate(async () => {
    for (const [fullName, phone] of [['Sarah Démo', '98 123 456'], ['Ahmed Démo', '97 654 321']] as const) {
      await window.misk.customers.save({ fullName, phone, email: '', notes: '' })
    }
  })
  await page.reload()
  const card = page.getByRole('region', { name: 'Fiche du client' })
  const list = page.getByRole('region', { name: 'Liste des clients' })
  const question = page.getByRole('alertdialog')

  await test.step('Sarah buys, and starts another sale', async () => {
    await go(page, 'Clients')
    await list.getByRole('link', { name: /Sarah Démo/ }).click()
    await page.getByRole('button', { name: 'Vendre à ce client' }).click()
    await page.getByRole('button', { name: nbsp('Ajouter Musk Velvet 30_ml') }).click()
    await page.getByRole('button', { name: 'Encaisser la vente' }).click()
    await page.getByRole('button', { name: 'Valider la vente' }).click()
    await page.getByRole('button', { name: 'Nouvelle vente' }).click()
    await go(page, 'Clients')
    await list.getByRole('link', { name: /Sarah Démo/ }).click()
    await expect(card).toContainText('reçu')
    await page.getByRole('button', { name: 'Vendre à ce client' }).click()
    await expect(page.getByRole('complementary', { name: 'Panier' })).toContainText('Sarah Démo')
  })

  await test.step('putting aside is offered first, and keeps the card', async () => {
    await go(page, 'Clients')
    await list.getByRole('link', { name: /Sarah Démo/ }).click()
    await page.getByRole('button', { name: 'Supprimer Sarah Démo' }).click()
    await expect(question).toContainText('Sa vente reste')
    await question.getByRole('button', { name: 'Désactiver' }).click()
    await expect(card.getByRole('button', { name: 'Réactiver' })).toBeVisible()
    await card.getByRole('button', { name: 'Réactiver' }).click()
    await expect(card.getByRole('button', { name: 'Désactiver' })).toBeVisible()
  })

  await test.step('deleted, Sarah leaves the list and the sale in progress', async () => {
    await page.getByRole('button', { name: 'Supprimer Sarah Démo' }).click()
    await shot(page, '112-customer-delete')
    await question.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await expect(page.getByText('La fiche de Sarah Démo est supprimée')).toBeVisible()
    await expect(list.getByRole('link', { name: /Sarah/ })).toHaveCount(0)
    await expect(card.getByRole('heading', { name: 'Ahmed Démo' })).toBeVisible()
    await go(page, 'Nouvelle vente')
    await expect(page.getByRole('complementary', { name: 'Panier' })).toContainText('Client (facultatif)')
  })

  await test.step('the sale keeps the name', async () => {
    await go(page, 'Ventes passées')
    await expect(page.getByRole('listitem').filter({ hasText: '-000001' })).toContainText('Sarah Démo')
    await page.getByRole('link', { name: /-000001/ }).click()
    await expect(page.getByText('Sarah Démo', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Sarah Démo' })).toHaveCount(0)
  })
  expect(errors).toEqual([])
})

test('the owner keeps only the features that are needed', async ({ boutique }) => {
  const { page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet'])
  const feature = (name: string) => page.getByRole('switch', { name, exact: true })
  const entry = (name: string) => menu(page).getByRole('link', { name, exact: true })

  await test.step('each one switched off leaves the menu at once', async () => {
    await go(page, 'Fonctions')
    await shot(page, '113-features')
    for (const name of ['Boutique', 'Fournitures', 'Clients', 'Caisse', 'Finances', 'Rapports']) {
      await expect(entry(name)).toBeVisible()
      await feature(name).click()
      await expect(feature(name)).not.toBeChecked()
      await expect(entry(name)).toHaveCount(0)
    }
    // Loyalty is nothing without customers.
    await expect(entry('Fidélité')).toHaveCount(0)
    await expect(feature('Fidélité')).toBeDisabled()
    await expect(page.getByText("Activez d'abord « Clients ».")).toBeVisible()
    await shot(page, '114-features-off')
    await expect(menu(page).getByRole('link')).toHaveText(['Nouvelle vente', 'Accueil', 'Ventes passées', 'Parfums et stock', 'Réglages', /^Mon compte,/])
  })

  await test.step('the screens no longer mention them', async () => {
    await go(page, 'Accueil')
    await expect(page.getByRole('heading', { name: 'Bonjour Amira' })).toBeVisible()
    await expect(page.locator('main [data-slot=skeleton]')).toHaveCount(0)
    await shot(page, '115-home-features-off')
    await go(page, 'Nouvelle vente')
    await expect(page.getByRole('button', { name: 'Client (facultatif)' })).toHaveCount(0)
    await expect(page.getByText("La caisse n'est pas ouverte")).toHaveCount(0)
    await page.getByRole('button', { name: nbsp('Ajouter Musk Velvet 30_ml') }).click()
    await page.getByRole('button', { name: 'Encaisser la vente' }).click()
    await page.getByRole('button', { name: 'Valider la vente' }).click()
    await expect(page.getByText('Vente enregistrée')).toBeVisible()
    await page.getByRole('button', { name: 'Nouvelle vente' }).click()
    await go(page, 'Parfums et stock')
    await page.getByRole('button', { name: 'Modifier Musk Velvet' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('dialog').getByText(/vous coûte/)).toHaveCount(0)
    await page.keyboard.press('Escape')
  })

  await test.step('nor can they be reached otherwise', async () => {
    await page.evaluate(() => {
      location.hash = '#/finances'
    })
    await expect(page.getByRole('heading', { name: 'Bonjour Amira' })).toBeVisible()
    const refused = await page.evaluate(() => window.misk.customers.list())
    expect(refused).toMatchObject({ ok: false, error: { code: 'INVALID_STATE' } })
  })

  await test.step('switched on again, everything is back', async () => {
    await go(page, 'Fonctions')
    for (const name of ['Finances', 'Clients', 'Caisse']) await feature(name).click()
    await expect(feature('Fidélité')).toBeChecked()
    await expect(entry('Fidélité')).toBeVisible()
    await go(page, 'Finances')
    // What was sold in the meantime is counted.
    await expect(page.getByRole('region', { name: "Chiffre d'affaires", exact: true })).toContainText(nbsp('45,000_DT'))
  })
  expect(errors.filter((text) => !text.includes('403'))).toEqual([])
})
