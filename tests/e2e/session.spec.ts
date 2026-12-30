import type { Page } from '@playwright/test'
import { expect, login, menu, test, watchErrors } from './launch'

/** A computer that is busy for an instant: timers come after the answers of the application. */
const slowDown = (page: Page) => page.evaluate(() => {
  const real = window.setTimeout.bind(window)
  window.setTimeout = ((work: () => void, delay = 0) => real(work, delay + 40)) as typeof window.setTimeout
})

test('signing out on a busy computer shows the login, never an empty window', async ({ boutique }) => {
  const { page } = await boutique.open()
  const errors = watchErrors(page)
  await boutique.configure(page)
  await login(page)
  await expect(menu(page)).toBeVisible()
  await slowDown(page)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()

  // The next person signs in, and rights withdrawn meanwhile end the session cleanly.
  await login(page)
  await expect(menu(page)).toBeVisible()
  await page.evaluate(() => window.misk.auth.logout())
  await menu(page).getByRole('link', { name: 'Ventes passées', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()
  expect(errors).toEqual([])
})

test('an unexpected failure of the whole window offers a way back', async ({ boutique }) => {
  const { page } = await boutique.open()
  await boutique.configure(page)
  await login(page)
  await expect(menu(page)).toBeVisible()
  // Used by the menu itself, which no screen boundary covers.
  await page.evaluate(() => {
    const original = Array.prototype.flat
    ;(window as unknown as { repair: () => void }).repair = () => void (Array.prototype.flat = original)
    Array.prototype.flat = () => { throw new Error('broken on purpose') }
  })
  await page.evaluate(() => { location.hash = '#/compte' })
  await expect(page.getByText("L'application a rencontré un problème")).toBeVisible()
  await page.evaluate(() => (window as unknown as { repair: () => void }).repair())
  await page.getByRole('button', { name: 'Rouvrir' }).click()
  await expect(menu(page)).toBeVisible()
})
