/**
 * Installs the application on this computer, uses it, updates it from version to
 * version through its own screen, then uninstalls it. The shop's data must
 * survive everything.
 *
 * Only for a computer that can be thrown away (GitHub's, a virtual machine): it
 * uses the real installation and data folders.
 *
 *   node scripts/test-installer.mjs <folder> <folder> [...]
 *
 * Each folder holds one version, oldest first: installer, blockmap, latest.yml.
 */
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { launch, until } from './packaged.mjs'

const folders = process.argv.slice(2).map((folder) => path.resolve(folder))
if (folders.length < 2) throw new Error('Usage: node scripts/test-installer.mjs <folder> <folder> [...]')
const LOCAL = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
const DATA = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'Misk Fragrance')
// Neither folder followed the change of name: an update goes where the program already is.
const PLACE = path.join(LOCAL, 'Programs', 'misk-fragrance')
if (!process.env.CI) throw new Error('This installs and removes the application for real: only on a computer that can be thrown away (CI=true).')
for (const taken of [PLACE, DATA]) if (fs.existsSync(taken)) throw new Error(`Already there, refusing to touch it: ${taken}`)

const OWNER = { username: 'amira', password: 'jasmin-de-nuit' }
const versionOf = (folder) => /^version: (.+)$/m.exec(fs.readFileSync(path.join(folder, 'latest.yml'), 'utf8'))[1].trim()
/** The program was called Misk Fragrance until 0.5.0. */
const titleOf = (folder) => (fs.existsSync(path.join(folder, `Misk-Fragrance-Setup-${versionOf(folder)}.exe`)) ? 'Misk Fragrance' : 'FragDesk')
const setupOf = (folder) => path.join(folder, `${titleOf(folder).replace(' ', '-')}-Setup-${versionOf(folder)}.exe`)
const exeOf = (title) => path.join(PLACE, `${title}.exe`)
const uninstallerOf = (title) => path.join(PLACE, `Uninstall ${title}.exe`)
const shortcutsOf = (title) => [
  path.join(os.homedir(), 'Desktop', `${title}.lnk`),
  path.join(path.dirname(DATA), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${title}.lnk`)
]
const step = (text) => console.log(`ok   ${text}`)
const must = (condition, text) => {
  if (!condition) throw new Error(`FAILED: ${text}`)
  step(text)
}
const today = () => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}
const processes = (title) =>
  execFileSync('tasklist', ['/FI', `IMAGENAME eq ${title}.exe`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).split('\n').filter((line) => line.startsWith(`"${title}.exe"`)).length

/** Stands for GitHub. `mode` spoils the installer on purpose. */
let feed = { folder: folders[0], mode: 'good' }
const server = http.createServer((request, response) => {
  const file = path.join(feed.folder, path.basename(new URL(request.url, 'http://localhost').pathname))
  if (!fs.existsSync(file)) return void response.writeHead(404).end()
  const isInstaller = file.endsWith('.exe')
  if (file.endsWith('.blockmap')) return void response.writeHead(404).end()
  const content = fs.readFileSync(file)
  if (isInstaller && feed.mode === 'altered') content[content.length >> 1] ^= 0xff
  response.writeHead(200, { 'Content-Length': content.length })
  if (isInstaller && feed.mode === 'cut') {
    response.write(content.subarray(0, content.length >> 1))
    return void setTimeout(() => response.destroy(), 200)
  }
  response.end(content)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const address = `http://127.0.0.1:${server.address().port}`

/** Opens the installed copy, with its update address turned to this computer. */
async function open(title, options = {}) {
  fs.writeFileSync(
    path.join(PLACE, 'resources', 'app-update.yml'), `provider: generic\nurl: ${address}\nupdaterCacheDirName: misk-fragrance-updater\n`
  )
  const app = await launch(exeOf(title), DATA)
  if (options.signIn !== false) {
    await app.page.getByLabel("Nom d'utilisateur").fill(OWNER.username)
    await app.page.getByLabel('Mot de passe', { exact: true }).fill(OWNER.password)
    await app.page.getByRole('button', { name: 'Se connecter' }).click()
    // From 0.2.0, the first sign-in opens a guide over the screen. Versions before do not know it.
    const me = await until('the session is open', 30, () => ask(app.page, 'auth', 'me'))
    if (me.guideSeen === false) await app.page.getByRole('button', { name: 'Passer la visite' }).click()
    await app.page.getByRole('heading', { name: /^Bonjour/ }).waitFor()
  }
  return app
}
const ask = (page, domain, action, input) =>
  page.evaluate(async ([domain, action, input]) => {
    const result = await window.misk[domain][action](input)
    if (!result.ok) throw new Error(`${domain}.${action}: ${result.error.message}`)
    return result.data
  }, [domain, action, input])

let app = null
try {
  // --- First installation ---
  const first = titleOf(folders[0])
  execFileSync(setupOf(folders[0]), ['/S'])
  await until('the application is installed', 60, () => fs.existsSync(exeOf(first)) && fs.existsSync(uninstallerOf(first)))
  step(`version ${versionOf(folders[0])} installs without an administrator password`)
  must(shortcutsOf(first).every((file) => fs.existsSync(file)), 'a shortcut is on the desktop and in the Start menu')

  app = await open(first, { signIn: false })
  await app.page.getByRole('heading', { name: 'Votre boutique' }).waitFor()
  await ask(app.page, 'setup', 'complete', {
    boutique: { name: 'Boutique de démonstration', phone: '', address: '', email: '', taxId: '', currency: 'TND', language: 'fr', logoId: null },
    admin: { fullName: 'Amira Démo', ...OWNER },
    preferences: { dateFormat: 'dd/MM/yyyy', receiptWidth: '80mm', receiptHeader: '', receiptFooter: '', autoBackup: 'daily', lowStockDefault: 5 }
  })
  await ask(app.page, 'auth', 'login', OWNER)
  const [size] = await ask(app.page, 'sizes', 'list')
  await ask(app.page, 'products', 'save', {
    name: 'Musc de démonstration', code: '', brand: '', category: '', description: '', imageId: null, loyaltyEligible: true, thresholdMilli: null,
    prices: [{ sizeId: size.id, priceMillimes: 45_000 }]
  })
  const [item] = await ask(app.page, 'stock', 'items')
  await ask(app.page, 'stock', 'receive', {
    clientRef: randomUUID(), type: 'initial', supplierId: null, reference: '', date: today(), lines: [{ itemId: item.id, quantityMilli: 1_000_000, costMillimes: null }]
  })
  await app.close()
  must(fs.existsSync(path.join(DATA, 'data', 'misk.sqlite')), 'the data is in the user folder, outside the program')

  // --- One update after the other ---
  for (const [index, folder] of folders.slice(1).entries()) {
    const [from, to] = [versionOf(folders[index]), versionOf(folder)]
    const [before, title] = [titleOf(folders[index]), titleOf(folder)]
    for (const mode of index === 0 ? ['cut', 'altered', 'good'] : ['good']) {
      feed = { folder, mode }
      app = await open(before)
      await app.page.evaluate(() => {
        location.hash = '#/a-propos'
      })
      await app.page.getByRole('button', { name: 'Rechercher une mise à jour' }).click()
      if (mode !== 'good') {
        const problem = await until('the bad file is refused', 90, async () => (await ask(app.page, 'updates', 'state')).problem)
        const { status, currentVersion } = await ask(app.page, 'updates', 'state')
        must(status === 'idle' && currentVersion === from, `a download that is ${mode} is refused: "${problem}"`)
        await app.close()
        continue
      }
      const install = app.page.getByRole('button', { name: `Installer la version ${to}` })
      await install.waitFor({ timeout: 90_000 })
      const visit = (hash) => app.page.evaluate((target) => {
        location.hash = target
      }, hash)
      await visit('#/vente')
      await app.page.getByRole('button', { name: /^Ajouter Musc de démonstration/ }).first().click()
      await visit('#/a-propos')
      await app.page.getByText('Une vente est en cours.').waitFor()
      must(await install.isDisabled(), 'no installation while a sale is in the cart')
      await visit('#/vente')
      await app.page.getByRole('button', { name: 'Vider le panier' }).click()
      await visit('#/a-propos')
      await install.click()
      await app.page.getByRole('button', { name: 'Installer et rouvrir' }).click()
      await Promise.race([app.exited, until('the application closes', 60, () => false)])
      step(`${from} closes to install ${to}`)
      await until(`version ${to} opens by itself`, 120, () => processes(title) > 0 && fs.existsSync(exeOf(title)) && installedVersion(title) === to)
      step(`${to} opens by itself`)
      // Opened by the installer, so out of reach of this script: closed, then opened again.
      await until('it settles', 30, () => processes(title) >= 3)
      execFileSync('taskkill', ['/IM', `${title}.exe`, '/F'], { stdio: 'ignore' })
      await until('it is closed', 20, () => processes(title) === 0)
      must(shortcutsOf(title).every((file) => fs.existsSync(file)), `the shortcuts open ${title}`)
      if (before !== title) must(![exeOf(before), ...shortcutsOf(before)].some((file) => fs.existsSync(file)), `nothing named ${before} is left`)

      app = await open(title)
      const info = await ask(app.page, 'app', 'info')
      must(info.version === to, `the application is version ${info.version}`)
      const products = await ask(app.page, 'products', 'list')
      must(products.length === 1 && products[0].name === 'Musc de démonstration', 'account and perfume are still there')
      const { entries } = await ask(app.page, 'backups', 'state')
      must(entries.filter((e) => e.kind === 'update' && e.isAvailable).length === index + 1, 'the data was saved before the update')
      await app.close()
    }
  }
  const log = fs.readFileSync(path.join(DATA, 'logs', 'misk.log'), 'utf8')
  must(!log.includes('ERROR'), 'no error logged')

  // --- Uninstallation ---
  const last = titleOf(folders.at(-1))
  execFileSync(uninstallerOf(last), ['/S'])
  await until('the program is removed', 60, () => !fs.existsSync(exeOf(last)))
  must(fs.existsSync(path.join(DATA, 'data', 'misk.sqlite')), "uninstalling keeps the shop's data")
} catch (error) {
  console.error(String(error))
  const log = path.join(DATA, 'logs', 'misk.log')
  if (fs.existsSync(log)) console.error(`--- misk.log ---\n${fs.readFileSync(log, 'utf8').slice(-6000)}`)
  await app?.close().catch(() => undefined)
  process.exit(1)
}
server.close()
process.exit(0)

/** Read from the program file itself. */
function installedVersion(title) {
  try {
    return execFileSync(
      'powershell', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${exeOf(title).replaceAll("'", "''")}').VersionInfo.ProductVersion`], { encoding: 'utf8' }
    ).trim().replace(/^(\d+\.\d+\.\d+)\.\d+$/, '$1')
  } catch {
    return ''
  }
}
