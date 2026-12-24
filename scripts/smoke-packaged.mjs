/**
 * Starts the packaged application with a temporary data folder and checks what
 * only packaging can break: native module, migrations, page, security fuses.
 *
 *   node scripts/smoke-packaged.mjs "<folder>/win-unpacked"
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from '@playwright/test'

const folder = process.argv[2]
if (!folder) throw new Error('Usage: node scripts/smoke-packaged.mjs <win-unpacked>')
const exe = path.join(folder, 'Misk Fragrance.exe')
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'misk-smoke-'))
const portFile = path.join(data, 'DevToolsActivePort')
const checks = []
const check = (name, ok) => checks.push([name, ok])

check('no sample application left', !fs.existsSync(path.join(folder, 'resources', 'default_app.asar')))

const child = spawn(exe, [`--user-data-dir=${data}`, '--remote-debugging-port=0'], { stdio: 'ignore' })
let browser
try {
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100))
  const [port] = fs.readFileSync(portFile, 'utf8').split('\n')
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.waitForEvent('page'))
  await page.getByRole('heading', { name: 'Votre boutique' }).waitFor({ timeout: 15_000 })

  check('page served from misk://', page.url().startsWith('misk://app/'))
  const state = await page.evaluate(() => window.misk.app.state())
  check('database created and migrated', state.ok && state.data.status === 'fresh')
  check('database in the data folder', fs.existsSync(path.join(data, 'data', 'misk.sqlite')))
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''))
  })
  check('bundled fonts loaded', fonts.includes('Gilda Display') && fonts.includes('Hanken Grotesk Variable'))
  const log = path.join(data, 'logs', 'misk.log')
  check('no error logged', !fs.existsSync(log) || !fs.readFileSync(log, 'utf8').includes('ERROR'))
} finally {
  await browser?.close().catch(() => undefined)
  child.kill()
}

// With the fuse off, the executable must not turn into a plain Node runtime.
const asNode = spawnSync(exe, ['-e', 'console.log("NODE")', `--user-data-dir=${data}-node`], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 4000, encoding: 'utf8'
})
check('cannot be used as a Node runtime', !asNode.stdout?.includes('NODE'))

await new Promise((r) => setTimeout(r, 500))
for (const dir of [data, `${data}-node`]) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
for (const [name, ok] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
process.exit(checks.length === 7 && checks.every(([, ok]) => ok) ? 0 : 1)
