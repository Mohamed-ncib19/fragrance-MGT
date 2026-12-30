import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { expect, go, login, nbsp, shot, stockShop, stubPrint, test, watchErrors } from './launch'

const sellOne = async (page: Page, name: string): Promise<void> => {
  await go(page, 'Nouvelle vente')
  await page.getByRole('button', { name: nbsp(`Ajouter ${name} 30_ml`) }).click()
  await page.getByRole('button', { name: 'Encaisser la vente' }).click()
  await page.getByRole('button', { name: 'Valider la vente' }).click()
  await expect(page.getByText('Vente enregistrée')).toBeVisible()
}
const value = (page: Page, label: string) => page.getByRole('region', { name: label, exact: true })

test('costs, tax, cash drawer, expenses, profit and reports', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet', 'Floral Dream'])
  await shot(page, '40-dashboard-empty')

  await test.step('the owner sets the tax contained in the prices', async () => {
    await go(page, 'Général')
    await page.getByLabel('TVA comprise dans vos prix').fill('19')
    await page.getByLabel('Matricule fiscal', { exact: false }).first().fill('0000000/A/M/000')
    await page.getByRole('button', { name: 'Enregistrer les paramètres' }).click()
    await expect(page.getByText('Paramètres enregistrés')).toBeVisible()
  })

  await test.step('the drawer is opened from the reminder at the till', async () => {
    await go(page, 'Nouvelle vente')
    await shot(page, '41-pos-closed-drawer')
    await page.getByRole('link', { name: 'Ouvrir la caisse' }).click()
    await page.getByRole('button', { name: 'Ouvrir la caisse' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Ouvrir la caisse' }).click()
    await expect(page.getByRole('dialog').locator('[aria-invalid=true]')).toHaveCount(1)
    await page.getByLabel('Espèces dans le tiroir').fill('100')
    await page.getByRole('dialog').getByRole('button', { name: 'Ouvrir la caisse' }).click()
    await expect(page.getByText('Le tiroir devrait contenir')).toBeVisible()
  })

  await test.step('a sale shows its tax on the receipt', async () => {
    await sellOne(page, 'Musk Velvet')
    await stubPrint(page)
    await page.getByRole('button', { name: 'Imprimer le reçu' }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { printed: string[] }).printed.length)).toBe(1)
    const receipt = await page.evaluate(() => (window as unknown as { printed: string[] }).printed[0]!)
    for (const text of ['MF : 0000000/A/M/000', nbsp('dont TVA 19_%7,185')]) expect(receipt).toContain(text)
    await page.getByRole('button', { name: 'Nouvelle vente' }).click()
    await expect(page.getByText("La caisse n'est pas ouverte")).toHaveCount(0)
  })

  await test.step('no profit is given until the owner has declared the cost', async () => {
    await go(page, 'Finances')
    await expect(value(page, "Chiffre d'affaires")).toContainText(nbsp('45,000_DT'))
    await expect(value(page, 'Bénéfice net')).toContainText('Il manque des coûts')
    await shot(page, '42-finance-uncosted')
    await page.getByRole('link', { name: 'Indiquer les coûts' }).click()
    await expect(page.getByRole('row', { name: /Musk Velvet/ })).toContainText(nbsp('45,000_DT'))
    // Straight to the costs, already unfolded.
    await page.getByRole('button', { name: 'Indiquer le coût de Musk Velvet' }).click()
    await page.getByLabel(nbsp('Coût 30_ml')).fill('12')
    // 45 / 1,19 - 12
    await expect(page.getByRole('dialog')).toContainText(nbsp('25,815_DT'))
    await shot(page, '43-cost-form')
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await go(page, 'Finances')
    await expect(value(page, 'Bénéfice net')).toContainText(nbsp('25,815_DT'))
  })

  await test.step('a declared cost changes from a date, and is never blanked', async () => {
    await go(page, 'Parfums et stock')
    await page.getByRole('button', { name: 'Modifier Musk Velvet' }).click()
    await page.getByRole('button', { name: /Ce que chaque flacon vous coûte/ }).click()
    await expect(page.getByLabel('Nouveaux coûts à partir du')).toHaveCount(0)
    await page.getByLabel(nbsp('Coût 30_ml')).fill('')
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('Indiquez le nouveau coût')).toBeVisible()
    await page.getByLabel(nbsp('Coût 30_ml')).fill('15')
    await expect(page.getByLabel('Nouveaux coûts à partir du')).toBeVisible()
    await page.getByRole('button', { name: 'Annuler', exact: true }).click()
  })

  await test.step('an expense lowers the profit, until it is cancelled', async () => {
    await go(page, 'Finances')
    await page.getByRole('button', { name: 'Nouvelle dépense' }).click()
    await page.getByRole('button', { name: 'Enregistrer la dépense' }).click()
    await expect(page.getByText('Indiquez une catégorie')).toBeVisible()
    await page.getByLabel('Catégorie').fill('Transport')
    await page.getByLabel('Montant').fill('10')
    await page.getByLabel("Payée avec l'argent de la caisse").click()
    await page.getByRole('button', { name: 'Enregistrer la dépense' }).click()
    await expect(value(page, 'Bénéfice net')).toContainText(nbsp('15,815_DT'))
    await expect(page.getByRole('list', { name: "Où va le chiffre d'affaires" })).toContainText(nbsp('Bénéfice net35_%'))
    await expect(page.getByRole('img', { name: /et bénéfice net, jour par jour/ })).toBeVisible()
    await page.getByRole('button', { name: 'Voir les chiffres' }).click()
    await expect(page.getByRole('row', { name: /45,000|37,815/ })).toContainText(nbsp('15,815_DT'))
    await page.getByRole('button', { name: 'Voir le graphique' }).click()
    await shot(page, '44-finance')
    await go(page, 'Caisse')
    await expect(page.getByText('Dépenses payées par la caisse')).toBeVisible()
    await go(page, 'Finances')
    await page.getByRole('button', { name: 'Dépenses', exact: true }).click()
    await page.getByRole('button', { name: /^Annuler la dépense Transport/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Annuler la dépense' }).click()
    await expect(page.getByRole('listitem', { name: 'Transport' })).toContainText('Annulée')
    await page.getByRole('button', { name: 'Opérations', exact: true }).click()
    await expect(page.getByText('Transport (annulation)')).toBeVisible()
    await page.getByRole('button', { name: 'Résultat', exact: true }).click()
    await expect(value(page, 'Bénéfice net')).toContainText(nbsp('25,815_DT'))
  })

  await test.step('the evening count records what is missing', async () => {
    await go(page, 'Caisse')
    await page.getByRole('button', { name: 'Compter et fermer' }).click()
    await page.getByLabel('Espèces comptées').fill('143')
    await expect(page.getByRole('dialog')).toContainText(nbsp('Manque 2,000_DT'))
    await page.getByLabel('Laissé dans le tiroir pour demain').fill('100')
    await expect(page.getByText(nbsp('Vous emportez 43,000_DT.'))).toBeVisible()
    await page.getByRole('button', { name: 'Fermer la caisse' }).click()
    await expect(page.getByText('La caisse est fermée')).toBeVisible()
    await expect(page.getByRole('row', { name: /143,000/ })).toContainText(nbsp('Manque 2,000_DT'))
    await shot(page, '45-cash')
  })

  await test.step('reports are shown, then saved as Excel and PDF', async () => {
    await go(page, 'Rapports')
    await expect(page.getByRole('img', { name: "Chiffre d'affaires par jour" })).toBeVisible()
    await shot(page, '46-report')
    await page.getByRole('button', { name: 'Voir les chiffres' }).click()
    await expect(page.getByRole('row', { name: /45,000/ })).toBeVisible()
    await page.getByRole('button', { name: 'Parfums', exact: true }).click()
    await expect(page.getByRole('row', { name: /Musk Velvet/ })).toContainText(nbsp('25,815_DT'))
    for (const [choice, name, signature] of [['Excel, pour vos calculs', 'rapport.xlsx', 'PK'], ['PDF, à imprimer ou envoyer', 'rapport.pdf', '%PDF']] as const) {
      const file = path.join(boutique.dataDir, name)
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath })
      }, file)
      await page.getByRole('button', { name: 'Exporter' }).click()
      await page.getByRole('menuitem', { name: choice }).click()
      // The PDF starts a second window: slow when several applications run at once.
      await expect(page.getByText(`${name} enregistré`)).toBeVisible({ timeout: 20_000 })
      expect(fs.readFileSync(file).subarray(0, signature.length).toString()).toBe(signature)
    }
    // The hidden window that drew the PDF is gone.
    expect(app.windows()).toHaveLength(1)
  })

  await test.step('the dashboard sums it up', async () => {
    await go(page, 'Accueil')
    await expect(value(page, "Aujourd'hui")).toContainText(nbsp('45,000_DT'))
    await expect(page.getByRole('img', { name: /Évolution du chiffre d'affaires/ })).toBeVisible()
    await expect(page.getByText('Quand vous aurez le temps')).toBeVisible()
    await shot(page, '47-dashboard')
    await page.getByRole('combobox', { name: 'Période' }).click()
    await page.getByRole('option', { name: "Aujourd'hui" }).click()
    await expect(value(page, "Aujourd'hui")).toHaveCount(1)
    await expect(page.getByRole('link', { name: 'Réglages' })).toBeInViewport({ ratio: 1 })
  })
  expect(errors).toEqual([])
})

test('a seller counts the drawer without knowing what is expected', async ({ boutique }) => {
  const { page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await stockShop(page, ['Musk Velvet'])
  await page.evaluate(async () => {
    const roles = await window.misk.roles.list()
    if (!roles.ok) throw new Error('roles')
    const roleId = roles.data.find((r) => r.name === 'Vendeur')!.id
    await window.misk.users.create({ fullName: 'Sami Démo', username: 'sami', roleId, password: 'provisoire-1', overrides: [] })
    await window.misk.auth.logout()
    await window.misk.auth.login({ username: 'sami', password: 'provisoire-1' })
    await window.misk.auth.changePassword({ currentPassword: 'provisoire-1', newPassword: 'definitif-2' })
  })
  await page.reload()
  await go(page, 'Caisse')
  await page.getByRole('button', { name: 'Ouvrir la caisse' }).click()
  await page.getByLabel('Espèces dans le tiroir').fill('50')
  await page.getByRole('dialog').getByRole('button', { name: 'Ouvrir la caisse' }).click()
  await expect(page.getByText('Ouverte', { exact: true })).toBeVisible()
  await sellOne(page, 'Musk Velvet')
  await page.getByRole('button', { name: 'Nouvelle vente' }).click()
  await go(page, 'Caisse')
  await expect(page.getByText('devrait contenir')).toHaveCount(0)
  await expect(page.getByText('Comptages')).toHaveCount(0)
  await page.getByRole('button', { name: 'Compter et fermer' }).click()
  await page.getByLabel('Espèces comptées').fill('90')
  await page.getByLabel('Laissé dans le tiroir pour demain').fill('50')
  await expect(page.getByRole('dialog')).not.toContainText(/Attendu|Manque|Trop/)
  await shot(page, '48-seller-count')
  await page.getByRole('button', { name: 'Fermer la caisse' }).click()
  await expect(page.getByText('Caisse fermée', { exact: true })).toBeVisible()

  for (const hash of ['finances', 'rapports']) {
    await page.evaluate((h) => void (location.hash = `#/${h}`), hash)
    await expect(page.getByRole('heading', { name: 'Bonjour Sami' })).toBeVisible()
  }
  const month = { preset: 'month' as const }
  const refused = await page.evaluate(async (query) => [
    await window.misk.finance.summary(query), await window.misk.finance.journal(query), await window.misk.expenses.list(query), await window.misk.cash.sessions({}),
    await window.misk.reports.get(query), await window.misk.reports.export({ ...query, format: 'pdf' }), await window.misk.dashboard.get(query),
    await window.misk.cash.move({ clientRef: crypto.randomUUID(), direction: 'out', amountMillimes: 1000, reason: 'Essai' })
  ], month)
  for (const result of refused) expect(result).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } })
  expect(errors).toEqual([])
})
