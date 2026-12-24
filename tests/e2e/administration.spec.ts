import { expect, login, shot, test } from './launch'

test('the owner manages people, roles, settings and reads the log', async ({ boutique }) => {
  const { app, page } = await boutique.open()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await boutique.configure(page)
  await login(page)
  const menu = page.getByRole('navigation', { name: 'Navigation principale' })

  await test.step('create a user with an individual exception', async () => {
    await menu.getByRole('link', { name: 'Utilisateurs' }).click()
    await page.getByRole('button', { name: 'Ajouter un utilisateur' }).click()
    await page.getByLabel('Nom complet').fill('Sami Démo')
    await page.getByLabel("Nom d'utilisateur").fill('amira')
    await page.getByLabel('Mot de passe provisoire').fill('provisoire-1')
    await page.getByLabel('Rôle', { exact: true }).click()
    await page.getByRole('option', { name: 'Vendeur' }).click()
    await page.getByLabel('Voir le stock et ses mouvements').check()
    await expect(page.getByText('Ajouté', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Créer le compte' }).click()
    await expect(page.getByText('Déjà utilisé')).toBeVisible()
    await shot(page, '10-user-form')
    await page.getByLabel("Nom d'utilisateur").fill('sami')
    await page.getByRole('button', { name: 'Créer le compte' }).click()
    const row = page.getByRole('row', { name: /Sami Démo/ })
    await expect(row).toContainText('1 exception')
    await expect(row).toContainText('Mot de passe provisoire')
    await shot(page, '11-users')

    // Adding the next person at once: the notification must not cover the buttons.
    await page.getByRole('button', { name: 'Ajouter un utilisateur' }).click()
    await page.getByRole('button', { name: 'Créer le compte' }).click({ trial: true })
    const notice = (await page.locator('[data-sonner-toast]').first().boundingBox())!
    for (const name of ['Créer le compte', 'Annuler']) {
      const button = (await page.getByRole('button', { name }).boundingBox())!
      expect(
        notice.x + notice.width <= button.x || button.x + button.width <= notice.x ||
        notice.y + notice.height <= button.y || button.y + button.height <= notice.y,
        `the notification covers "${name}"`
      ).toBe(true)
    }
    await page.getByRole('button', { name: 'Annuler' }).click()
  })

  await test.step('deactivate after confirmation', async () => {
    await page.getByRole('button', { name: 'Actions pour Sami Démo' }).click()
    await page.getByRole('menuitem', { name: 'Désactiver le compte' }).click()
    await shot(page, '12-confirm')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Désactiver le compte' }).click()
    await expect(page.getByRole('row', { name: /Sami Démo/ })).toContainText('Désactivé')
  })

  await test.step('create and edit a role', async () => {
    await menu.getByRole('link', { name: 'Rôles et droits' }).click()
    await page.getByRole('button', { name: 'Créer un rôle' }).click()
    await page.getByLabel('Nom du rôle').fill('Stagiaire')
    await page.getByLabel('Voir les parfums et leurs prix').check()
    await page.getByRole('button', { name: 'Créer le rôle' }).click()
    await expect(page.getByRole('row', { name: /Stagiaire/ })).toContainText('1 sur')
    await shot(page, '13-roles')
  })

  await test.step('change settings', async () => {
    await menu.getByRole('link', { name: 'Paramètres' }).click()
    const save = page.getByRole('button', { name: 'Enregistrer les paramètres' })
    await expect(save).toBeDisabled()
    await page.getByLabel('Téléphone').fill('71 111 111')
    await shot(page, '14-settings')
    await save.click()
    await expect(page.getByText('Paramètres enregistrés')).toBeVisible()
  })

  await test.step('read the log', async () => {
    await menu.getByRole('link', { name: "Journal d'activité" }).click()
    await expect(page.getByRole('row', { name: /Paramètres modifiés/ })).toBeVisible()
    await page.getByRole('row', { name: /Paramètres modifiés/ }).getByRole('button', { name: 'Détail' }).click()
    await expect(page.getByText('71 111 111')).toBeVisible()
    expect(await page.evaluate(() => navigator.language)).toMatch(/^fr/)
    await shot(page, '15-audit')
  })

  await test.step('account, about, and a small window', async () => {
    await menu.getByRole('link', { name: 'Mon compte' }).click()
    await shot(page, '16-account')
    await menu.getByRole('link', { name: 'À propos' }).click()
    await expect(page.getByText('Version 0.1.0')).toBeVisible()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(960, 640))
    await menu.getByRole('link', { name: 'Utilisateurs' }).click()
    await expect(page.getByRole('heading', { name: 'Utilisateurs' })).toBeVisible()
    await shot(page, '17-small-window')
    await page.getByRole('button', { name: 'Ajouter un utilisateur' }).click()
    await expect(page.getByRole('button', { name: 'Créer le compte' })).toBeInViewport()
    await shot(page, '18-small-form')
    await page.getByRole('button', { name: 'Annuler' }).click()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(overflow).toBe(false)
  })
  expect(errors).toEqual([])
})
