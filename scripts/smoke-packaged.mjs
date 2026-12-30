/**
 * Starts the packaged application with a temporary data folder and checks what
 * only packaging can break: native module, migrations, page, security fuses.
 *
 *   node scripts/smoke-packaged.mjs "<folder>/win-unpacked"
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { launch, sleep } from './packaged.mjs'

const folder = process.argv[2]
if (!folder) throw new Error('Usage: node scripts/smoke-packaged.mjs <win-unpacked>')
const exe = path.join(folder, 'FragDesk.exe')
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'misk-smoke-'))
const checks = []
const check = (name, ok) => checks.push([name, ok])

check('no sample application left', !fs.existsSync(path.join(folder, 'resources', 'default_app.asar')))
// Written only when an installer is built, beside its latest.yml.
const hasInstaller = fs.existsSync(path.join(folder, '..', 'latest.yml'))
check('knows where updates are published', !hasInstaller || fs.existsSync(path.join(folder, 'resources', 'app-update.yml')))

const { page, close } = await launch(exe, data)
try {
  await page.getByRole('heading', { name: 'Votre boutique' }).waitFor({ timeout: 15_000 })
  check('page served from misk://', page.url().startsWith('misk://app/'))
  const state = await page.evaluate(() => window.misk.app.state())
  check('database created and migrated', state.ok && state.data.status === 'fresh')
  check('database in the data folder', fs.existsSync(path.join(data, 'data', 'misk.sqlite')))
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''))
  })
  check('bundled font loaded', fonts.includes('Hanken Grotesk Variable'))
  const pictures = await page.evaluate(() => [...document.images].map((image) => image.complete && image.naturalWidth > 0))
  check('logo shown', pictures.length > 0 && pictures.every(Boolean))
  const log = path.join(data, 'logs', 'misk.log')
  check('no error logged', !fs.existsSync(log) || !fs.readFileSync(log, 'utf8').includes('ERROR'))
} finally {
  await close()
}

// With the fuse off, the executable must not turn into a plain Node runtime.
const asNode = spawnSync(exe, ['-e', 'console.log("NODE")', `--user-data-dir=${data}-node`], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 4000, encoding: 'utf8'
})
check('cannot be used as a Node runtime', !asNode.stdout?.includes('NODE'))

await sleep(500)
for (const dir of [data, `${data}-node`]) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
for (const [name, ok] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
process.exit(checks.length === 9 && checks.every(([, ok]) => ok) ? 0 : 1)
