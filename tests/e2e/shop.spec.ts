import path from 'node:path'
import type { ElectronApplication, Page } from '@playwright/test'
import { expect, login, shot, test } from './launch'

const watchErrors = (page: Page): string[] => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  return errors
}
const menu = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })
const go = (page: Page, name: string) => menu(page).getByRole('link', { name, exact: true }).click()
const nbsp = (text: string): string => text.replaceAll('_', '\u00a0')

/** Demonstration catalogue, through the same bridge as the screens. */
async function stockShop(page: Page, names: string[], ml = 1000): Promise<void> {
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

const stubPrint = (page: Page) => page.evaluate(() => {
  const target = window as unknown as { printed: string[]; print: () => void }
  target.printed = []
  target.print = () => void target.printed.push(document.querySelector('.print-root')?.textContent ?? '')
})
const chooseImage = (app: ElectronApplication, file: string) => app.evaluate(({ dialog }, chosen) => {
  dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] })
}, file)

test('from an empty shop to a sale, a free perfume and a refund', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await shot(page, '20-login')
  await login(page)
  await expect(page.getByText('Pour bien démarrer')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeInViewport({ ratio: 1 })
  await shot(page, '21-home-empty')

  await test.step('add a perfume with its photo and prices', async () => {
    await go(page, 'Parfums')
    await page.getByRole('button', { name: 'Ajouter un parfum' }).first().click()
    await chooseImage(app, path.resolve('resources/icon.png'))
    await page.getByRole('button', { name: 'Choisir une photo' }).click()
    const photo = page.getByRole('img', { name: 'Photo du parfum' })
    await expect(photo).toBeVisible()
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await page.getByLabel('Nom du parfum').fill('Musk Velvet')
    await page.getByLabel('Marque').fill('Misk')
    await page.getByLabel(nbsp('30_ml')).fill('45')
    await page.getByLabel(nbsp('50_ml')).fill('abc')
    await page.getByRole('dialog').getByRole('button', { name: 'Ajouter le parfum' }).click()
    await expect(page.getByText('Prix invalide')).toBeVisible()
    await page.getByLabel(nbsp('50_ml')).fill('70,5')
    await shot(page, '22-product-form')
    await page.getByRole('dialog').getByRole('button', { name: 'Ajouter le parfum' }).click()
    const row = page.getByRole('row', { name: /Musk Velvet/ })
    await expect(row).toContainText('P001')
    await expect(row).toContainText(nbsp('70,500_DT'))
    await expect(row).toContainText('Épuisé')
  })

  await test.step('record its stock', async () => {
    await go(page, 'Stock')
    await page.getByRole('button', { name: 'Actions pour Musk Velvet' }).click()
    await page.getByRole('menuitem', { name: 'Entrée de stock' }).click()
    await page.getByLabel("Type d'entrée").click()
    await page.getByRole('option', { name: 'Stock de départ' }).click()
    await page.getByLabel('Quantité', { exact: true }).fill('500')
    await shot(page, '23-stock-entry')
    await page.getByRole('button', { name: "Enregistrer l'entrée" }).click()
    await expect(page.getByRole('row', { name: /Musk Velvet/ })).toContainText(nbsp('500_ml'))
  })

  await stockShop(page, ['Floral Dream', 'Amber Touch', 'Royal Oud', 'Pure Rose', 'Ocean Breeze'])
  await go(page, 'Parfums')
  await expect(page.getByRole('row', { name: /Ocean Breeze/ })).toBeVisible()
  await shot(page, '24-products')
  await go(page, 'Stock')
  await shot(page, '25-stock')

  await test.step('choose what the loyalty rule gives, then activate it', async () => {
    await go(page, 'Fidélité')
    await expect(page.getByText('Une dernière décision avant de commencer')).toBeVisible()
    await shot(page, '26-loyalty-undecided')
    await page.getByRole('button', { name: 'Choisir et activer' }).click()
    await page.getByRole('button', { name: 'Enregistrer la règle' }).click()
    await expect(page.getByText('Choisissez quel parfum peut être offert', { exact: true })).toBeVisible()
    await page.getByLabel('Parfum offert', { exact: true }).click()
    await page.getByRole('option', { name: 'Avec un volume ou un prix maximum' }).click()
    await page.getByLabel(/Volume maximum/).fill('50')
    await shot(page, '27-loyalty-rule')
    await page.getByRole('button', { name: 'Enregistrer la règle' }).click()
    await expect(page.getByText('Active', { exact: true })).toBeVisible()
    await expect(page.getByText(nbsp('Le suivant offert, 50_ml maximum'))).toBeVisible()
  })

  await test.step('sell five different perfumes, the fifth free', async () => {
    await go(page, 'Vente rapide')
    await stubPrint(page)
    await page.getByRole('button', { name: 'Client (facultatif)' }).click()
    await page.getByLabel('Rechercher un client').fill('98 123 456')
    await page.getByRole('button', { name: 'Nouveau client' }).click()
    await expect(page.getByLabel('Téléphone')).toHaveValue('98 123 456')
    await page.getByLabel('Nom complet').fill('Sarah Démo')
    await page.getByRole('button', { name: 'Ajouter le client' }).click()
    const cart = page.getByRole('complementary', { name: 'Panier' })
    await expect(cart).toContainText('Sarah Démo')
    for (const name of ['Musk Velvet', 'Floral Dream', 'Amber Touch', 'Royal Oud']) {
      await page.getByRole('button', { name: nbsp(`Ajouter ${name} 30_ml`) }).click()
    }
    await expect(cart.getByText('1 parfum offert')).toBeVisible()
    await expect(cart.getByRole('button', { name: /^Offrir/ })).toHaveCount(0)
    await page.getByRole('button', { name: nbsp('Ajouter Pure Rose 50_ml') }).click()
    await cart.getByRole('button', { name: 'Offrir Pure Rose' }).click()
    await expect(cart.getByText('Offert', { exact: true })).toBeVisible()
    // 45 + 45 + 50 + 55
    await expect(page.getByTestId('total')).toHaveText(nbsp('195,000_DT'))
    await shot(page, '28-pos')

    // Going to look at the stock does not lose the cart.
    await go(page, 'Stock')
    await go(page, 'Vente rapide')
    await expect(page.getByTestId('total')).toHaveText(nbsp('195,000_DT'))

    await cart.getByRole('button', { name: 'Encaisser la vente' }).click()
    await page.getByLabel('Montant reçu').fill('150')
    await expect(page.getByText(nbsp('Il manque 45,000_DT'))).toBeVisible()
    await expect(page.getByRole('button', { name: 'Valider la vente' })).toBeDisabled()
    await page.getByRole('button', { name: nbsp('200,000_DT') }).click()
    await expect(page.getByRole('dialog')).toContainText(nbsp('5,000_DT'))
    await shot(page, '29-pay')
    await page.getByLabel('Montant reçu').press('Enter')
    await expect(page.getByText('Vente enregistrée')).toBeVisible()
    await shot(page, '30-done')

    await page.getByRole('button', { name: 'Imprimer le reçu' }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { printed: string[] }).printed.length)).toBe(1)
    const receipt = await page.evaluate(() => (window as unknown as { printed: string[] }).printed[0]!)
    for (const text of ['Misk Fragrance (démo)', '71 000 000', '-000001', 'Sarah Démo', 'Offert', nbsp('195,000_DT'), 'Monnaie rendue5,000']) expect(receipt).toContain(text)
    await page.getByRole('button', { name: 'Nouvelle vente' }).click()
    await expect(cart).toContainText('Client (facultatif)')
  })

  await test.step('the receipt prints alone on the page', async () => {
    await go(page, 'Ventes')
    await shot(page, '31-sales')
    await page.getByRole('link', { name: /-000001$/ }).click()
    // Printing left pending, so that the printed page can be looked at.
    await page.evaluate(() => {
      document.fonts.ready.then = () => new Promise(() => undefined) as never
    })
    await page.getByRole('button', { name: 'Imprimer le reçu' }).click()
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.print-root')).toBeVisible()
    await expect(page.locator('#root')).toBeHidden()
    await shot(page, '32-receipt')
    await page.emulateMedia({ media: 'screen' })
    await page.reload()
  })

  await test.step('refund one bottle as a loss and another back to stock', async () => {
    await page.getByRole('button', { name: 'Rembourser' }).click()
    await page.getByLabel(nbsp('Quantité retournée, Musk Velvet 30_ml')).click()
    await page.getByRole('option', { name: '1 flacon' }).click()
    await expect(page.getByText('a déjà servi à obtenir un parfum offert')).toBeVisible()
    await page.getByRole('switch', { name: nbsp('Remettre en stock, Musk Velvet 30_ml') }).click()
    await page.getByLabel(nbsp('Quantité retournée, Floral Dream 30_ml')).click()
    await page.getByRole('option', { name: '1 flacon' }).click()
    await page.getByLabel('Raison').fill('Allergie')
    await shot(page, '33-refund')
    await page.getByRole('button', { name: nbsp('Rembourser 90,000_DT') }).click()
    await expect(page.getByText('Remboursée en partie')).toBeVisible()
    await expect(page.getByRole('row', { name: /Floral Dream/ })).toContainText('1 retourné')
    await expect(page.getByText('retourné')).toHaveCount(2)
    await shot(page, '34-sale')
    await go(page, 'Stock')
    // 500 - 30, lost; 1000 - 30 + 30, returned.
    await expect(page.getByRole('row', { name: /Musk Velvet/ })).toContainText(nbsp('470_ml'))
    await expect(page.getByRole('row', { name: /Floral Dream/ })).toContainText(nbsp('1_000_ml'))
  })

  await test.step('customer file, movements and log', async () => {
    await go(page, 'Clients')
    await expect(page.getByRole('row', { name: /Sarah Démo/ })).toContainText(nbsp('105,000_DT'))
    await shot(page, '35-customers')
    await page.getByRole('link', { name: 'Sarah Démo' }).click()
    await expect(page.getByText('Parfums reçus en cadeau')).toBeVisible()
    await shot(page, '36-customer')
    await go(page, 'Stock')
    await page.getByRole('link', { name: 'Mouvements' }).click()
    await expect(page.getByRole('row', { name: /Retour client/ })).toContainText(nbsp('+30_ml'))
    await shot(page, '37-movements')
    await go(page, "Journal d'activité")
    await expect(page.getByRole('row', { name: /Vente remboursée/ })).toBeVisible()
    await page.getByRole('row', { name: /Vente encaissée/ }).getByRole('button', { name: 'Détail' }).click()
    await expect(page.getByText('Parfums offerts')).toBeVisible()
  })
  expect(errors).toEqual([])
})

test('a screen that fails keeps the menu and the cart', async ({ boutique }) => {
  const { page } = await boutique.open()
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet'])
  await go(page, 'Vente rapide')
  await page.getByRole('button', { name: nbsp('Ajouter Musk Velvet 30_ml') }).click()
  await expect(page.getByTestId('total')).toHaveText(nbsp('45,000_DT'))
  // Dates are formatted by every line of the sales list: break them there only.
  await page.evaluate(() => {
    const original = Date.prototype.getFullYear
    ;(window as unknown as { repair: () => void }).repair = () => void (Date.prototype.getFullYear = original)
    Date.prototype.getFullYear = () => { throw new Error('broken on purpose') }
  })
  await go(page, 'Stock')
  await page.getByRole('button', { name: 'Entrée de stock' }).click()
  await expect(page.getByText("Cet écran a rencontré un problème")).toBeVisible()
  await page.evaluate(() => (window as unknown as { repair: () => void }).repair())
  await page.getByRole('button', { name: 'Réessayer' }).click()
  await expect(page.getByRole('row', { name: /Musk Velvet/ })).toBeVisible()
  await go(page, 'Vente rapide')
  await expect(page.getByTestId('total')).toHaveText(nbsp('45,000_DT'))
})

test('prepare a perfume, count, lose, and manage sizes and suppliers', async ({ boutique }) => {
  const { page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet'], 100)
  await go(page, 'Stock')

  const newItem = async (name: string, quantity: string): Promise<void> => {
    await page.getByRole('button', { name: 'Nouvel article' }).click()
    await page.getByLabel('Nom', { exact: true }).fill(name)
    await page.getByRole('button', { name: "Ajouter l'article" }).click()
    await page.getByRole('button', { name: `Actions pour ${name}` }).click()
    await page.getByRole('menuitem', { name: 'Entrée de stock' }).click()
    await page.getByLabel('Quantité', { exact: true }).fill(quantity)
    await page.getByRole('button', { name: "Enregistrer l'entrée" }).click()
    await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText(nbsp(`${quantity}_ml`))
  }

  await test.step('supplier and ingredients', async () => {
    await page.getByRole('button', { name: 'Fournisseurs' }).click()
    await page.getByRole('button', { name: 'Nouveau fournisseur' }).click()
    await page.getByLabel('Nom du fournisseur').fill('Essences Démo')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByRole('button', { name: 'Modifier Essences Démo' })).toBeVisible()
    await page.getByRole('button', { name: 'Fermer' }).click()
    await page.getByRole('button', { name: 'Ingrédients' }).click()
    await newItem('Concentré musc', '200')
    await newItem('Alcool 96', '900')
  })

  await test.step('preparation', async () => {
    await page.getByRole('button', { name: 'Préparer un parfum' }).click()
    await page.getByLabel('Parfum préparé').click()
    await page.getByRole('option', { name: /Musk Velvet/ }).click()
    await page.getByRole('button', { name: 'Ajouter un ingrédient' }).click()
    for (const [index, name, quantity] of [[1, /Concentré musc/, '130'], [2, /Alcool 96/, '520']] as const) {
      const line = page.getByRole('group', { name: `Ingrédient ${index}` })
      await line.getByRole('combobox').click()
      await page.getByRole('option', { name }).click()
      await line.getByLabel('Quantité utilisée').fill(quantity)
    }
    await page.getByLabel('Parfum obtenu').fill('640,5')
    await expect(page.getByText(nbsp('650_ml de liquide utilisés'))).toBeVisible()
    await shot(page, '40-prepare')
    await page.getByRole('button', { name: 'Enregistrer la préparation' }).click()
    await expect(page.getByRole('row', { name: /Concentré musc/ })).toContainText(nbsp('70_ml'))
    await shot(page, '41-ingredients')
    await page.getByRole('button', { name: 'Parfums', exact: true }).click()
    await expect(page.getByRole('row', { name: /Musk Velvet/ })).toContainText(nbsp('740,5_ml'))
  })

  await test.step('count and loss', async () => {
    await page.getByRole('button', { name: 'Actions pour Musk Velvet' }).click()
    await page.getByRole('menuitem', { name: 'Corriger après comptage' }).click()
    await page.getByLabel('Quantité comptée').fill('700')
    await expect(page.getByText(/Écart de −40,5/)).toBeVisible()
    await page.getByRole('button', { name: 'Enregistrer la correction' }).click()
    await expect(page.getByText('Indiquez la raison')).toBeVisible()
    await page.getByLabel('Raison').fill('Inventaire')
    await shot(page, '42-count')
    await page.getByRole('button', { name: 'Enregistrer la correction' }).click()
    await expect(page.getByRole('row', { name: /Musk Velvet/ })).toContainText(nbsp('700_ml'))
    await page.getByRole('button', { name: 'Actions pour Musk Velvet' }).click()
    await page.getByRole('menuitem', { name: 'Perte ou utilisation' }).click()
    await page.getByLabel('Quantité sortie').fill('701')
    await page.getByLabel('Raison').fill('Casse')
    await page.getByRole('button', { name: 'Enregistrer la sortie' }).click()
    await expect(page.getByRole('alert')).toContainText('Stock insuffisant')
    await page.getByLabel('Quantité sortie').fill('10')
    await page.getByRole('button', { name: 'Enregistrer la sortie' }).click()
    await expect(page.getByRole('row', { name: /Musk Velvet/ })).toContainText(nbsp('690_ml'))
  })

  await test.step('sizes decided by the administrator', async () => {
    await go(page, 'Parfums')
    await page.getByRole('button', { name: 'Volumes des flacons' }).click()
    await page.getByLabel('Nouveau volume').fill('100')
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(page.getByRole('switch', { name: nbsp('Proposer 100_ml à la vente') })).toBeChecked()
    await page.getByRole('switch', { name: nbsp('Retirer un flacon vide de 30_ml à chaque vente') }).click()
    await expect(page.getByText(nbsp("La vente est bloquée quand il n'y a plus de flacon 30_ml."))).toBeVisible()
    await shot(page, '43-sizes')
    await page.getByRole('button', { name: 'Fermer' }).click()

    // No empty bottle counted yet: the sale says so and cannot be recorded.
    await go(page, 'Vente rapide')
    await page.getByRole('button', { name: nbsp('Ajouter Musk Velvet 50_ml') }).click()
    await expect(page.getByRole('button', { name: 'Encaisser la vente' })).toBeEnabled()
    await expect(page.getByRole('button', { name: nbsp('Ajouter Musk Velvet 30_ml') })).toBeDisabled()
  })
  expect(errors).toEqual([])
})

test('a seller works within the rules set by the administrator', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet', 'Floral Dream', 'Amber Touch', 'Royal Oud', 'Pure Rose', 'Ocean Breeze', 'Nuit de Jasmin'], 90)
  const created = await page.evaluate(async () => {
    const roles = await window.misk.roles.list()
    if (!roles.ok) return roles
    return window.misk.users.create({
      fullName: 'Sami Démo', username: 'sami', roleId: roles.data.find((r) => r.name === 'Vendeur')!.id, password: 'provisoire-1', overrides: []
    })
  })
  expect(created.ok).toBe(true)

  await test.step('discount limit in the settings', async () => {
    await go(page, 'Paramètres')
    await page.getByLabel('Remise maximum, en %').fill('10')
    await page.getByLabel('Délai de remboursement, en jours').fill('7')
    await shot(page, '50-settings-rules')
    await page.getByRole('button', { name: 'Enregistrer les paramètres' }).click()
    await expect(page.getByText('Paramètres enregistrés')).toBeVisible()
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
  })

  await login(page, 'sami', 'provisoire-1')
  await page.getByLabel('Mot de passe actuel').fill('provisoire-1')
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('lavande-2026')
  await page.getByLabel(/Confirmer/).fill('lavande-2026')
  await page.getByRole('button', { name: /mot de passe/i }).last().click()
  await expect(menu(page)).toBeVisible()
  for (const name of ['Paramètres', 'Utilisateurs', "Journal d'activité"]) await expect(menu(page).getByRole('link', { name })).toHaveCount(0)
  await shot(page, '51-seller-home')

  await test.step('small window: sell with a discount inside the limit', async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(960, 640))
    await go(page, 'Vente rapide')
    await page.getByLabel('Rechercher un parfum').fill('musk')
    await expect(page.getByRole('button', { name: /^Ajouter Floral/ })).toHaveCount(0)
    await page.getByRole('button', { name: nbsp('Ajouter Musk Velvet 30_ml') }).click()
    await page.getByRole('button', { name: 'Une unité de plus, Musk Velvet' }).click()
    await page.getByRole('button', { name: 'Remise sur Musk Velvet' }).click()
    await page.getByLabel('Pourcentage', { exact: true }).fill('15')
    await page.getByRole('button', { name: 'Appliquer' }).click()
    await expect(page.getByText('10 % maximum')).toBeVisible()
    await page.getByLabel('Pourcentage', { exact: true }).fill('10')
    await page.getByRole('button', { name: 'Appliquer' }).click()
    await expect(page.getByTestId('total')).toHaveText(nbsp('81,000_DT'))
    await page.getByLabel('Rechercher un parfum').fill('')
    await expect(page.getByRole('button', { name: 'Encaisser la vente' })).toBeInViewport()
    await shot(page, '52-pos-small')
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  })

  await test.step('not enough stock blocks the sale', async () => {
    for (const _ of [1, 2]) await page.getByRole('button', { name: 'Une unité de plus, Musk Velvet' }).click()
    await expect(page.getByRole('alert')).toContainText(nbsp('Stock insuffisant pour Musk Velvet : il reste 90_ml, il en faut 120_ml.'))
    await expect(page.getByRole('button', { name: 'Encaisser la vente' })).toBeDisabled()
    await shot(page, '53-pos-blocked')
    await page.getByRole('button', { name: 'Une unité de moins, Musk Velvet' }).click()
    await page.getByRole('button', { name: 'Encaisser la vente' }).click()
    await page.getByRole('button', { name: 'Valider la vente' }).click()
    await expect(page.getByText('Vente enregistrée')).toBeVisible()
    await page.getByRole('button', { name: 'Nouvelle vente' }).click()
    await expect(page.getByRole('button', { name: nbsp('Ajouter Musk Velvet 30_ml') })).toBeDisabled()
  })

  await test.step('a refund is not offered to a seller, nor accepted', async () => {
    await go(page, 'Ventes')
    await page.getByRole('link', { name: /-000001$/ }).click()
    await expect(page.getByRole('button', { name: 'Imprimer le reçu' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Rembourser' })).toHaveCount(0)
    const refused = await page.evaluate(() =>
      window.misk.sales.refund({ clientRef: crypto.randomUUID(), saleId: 1, reason: 'x', lines: [{ saleItemId: 1, quantity: 1, restock: true }] })
    )
    expect(refused).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } })
  })
  expect(errors.filter((text) => !text.includes('403'))).toEqual([])
})
