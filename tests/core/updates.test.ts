import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WINDOW, employee, openApp, shop, tempPaths, unwrap, withExtraMigration, type TestApp } from './helpers'

const SELLER = 2
const next = (version: string) => ({ version, publishedAt: Date.UTC(2026, 11, 25, 9), notes: '- Une correction' })
const state = async ({ app }: TestApp) => unwrap(await app.dispatch('updates.state', undefined, WINDOW))
const coded = (code: string): Error => Object.assign(new Error('failure'), { code })
/** A promise the test settles when it wants. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = (): void => undefined
  const promise = new Promise<void>((resolve) => {
    open = resolve
  })
  return { promise, open }
}

/** A shop with an update already downloaded. */
async function readyShop() {
  const test = await shop(['Musk Velvet'])
  test.releases.latest = next('1.0.1')
  await test.app.checkForUpdate()
  const backups = async () => (await test.run('backups.state', undefined)).entries.filter((e) => e.kind === 'update')
  return { ...test, backups }
}

describe('looking for an update', () => {
  it('says so when there is none', async () => {
    const test = await shop([])
    expect(await state(test)).toMatchObject({ status: 'idle', currentVersion: '1.0.0', available: null, checkedAt: null })
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'current', available: null, problem: null, checkedAt: test.clock.now.getTime() })
  })

  it('downloads in the background, shows progress, and installs nothing', async () => {
    const test = await shop([])
    const { promise, open } = gate()
    test.releases.latest = next('1.0.1')
    test.releases.wait.download = promise
    expect(await test.run('updates.check', undefined)).toMatchObject({ status: 'checking' })
    await expect.poll(() => state(test)).toMatchObject({ status: 'downloading', percent: 41, available: { version: '1.0.1' } })
    // Asking twice does not download twice.
    await test.run('updates.check', undefined)
    open()
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'ready', percent: null, available: { version: '1.0.1', notes: '- Une correction' } })
    expect(test.releases).toMatchObject({ downloads: ['1.0.1'], installs: 0 })
  })

  it.each([
    ['net::ERR_INTERNET_DISCONNECTED', /Pas de connexion/], ['ENOTFOUND', /Pas de connexion/],
    ['net::ERR_CONTENT_LENGTH_MISMATCH', /coupée/], ['net::ERR_CONNECTION_TIMED_OUT', /coupée/], ['ERR_UPDATER_LATEST_VERSION_NOT_FOUND', /Réessayez plus tard/]
  ])('explains %s without disturbing the shop', async (code, message) => {
    const test = await shop([])
    test.releases.failure.check = coded(code)
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'idle', problem: expect.stringMatching(message), checkedAt: null })
    test.releases.failure = {}
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'current', problem: null })
  })

  it('refuses an altered or interrupted download, then accepts a good one', async () => {
    const test = await shop([])
    test.releases.latest = next('1.0.1')
    test.releases.failure.download = coded('ERR_CHECKSUM_MISMATCH')
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'idle', problem: expect.stringContaining('refusé') })
    expect(await test.refused('updates.install', undefined)).toMatchObject({ code: 'INVALID_STATE' })
    test.releases.failure = {}
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'ready', problem: null })
  })

  it('keeps the version that is ready while offline, replaces it by a newer one, drops it when withdrawn', async () => {
    const test = await readyShop()
    test.releases.failure.check = coded('net::ERR_INTERNET_DISCONNECTED')
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'ready', available: { version: '1.0.1' }, problem: null })
    test.releases.failure = {}
    await test.app.checkForUpdate()
    expect(test.releases.downloads).toEqual(['1.0.1'])
    test.releases.latest = next('1.0.2')
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'ready', available: { version: '1.0.2' } })
    test.releases.latest = null
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'current', available: null })
    expect(await test.refused('updates.install', undefined)).toMatchObject({ code: 'INVALID_STATE' })
  })

  it('no longer offers an older file once a newer download has failed', async () => {
    const test = await readyShop()
    test.releases.latest = next('1.0.2')
    test.releases.failure.download = coded('net::ERR_CONNECTION_RESET')
    await test.app.checkForUpdate()
    expect(await state(test)).toMatchObject({ status: 'idle', problem: expect.any(String) })
    expect(await test.refused('updates.install', undefined)).toMatchObject({ code: 'INVALID_STATE' })
  })
})

describe('installing an update', () => {
  it('saves the data first, leaves a trace, then hands over once', async () => {
    const test = await readyShop()
    await test.sell([{ variantId: test.variant(0) }])
    await test.run('updates.install', undefined)
    expect(test.releases.installs).toBe(1)
    // The application is closing: it answers nothing else.
    expect(await state(test)).toMatchObject({ status: 'installing' })
    expect(await test.refused('sales.list', {})).toMatchObject({ code: 'INVALID_STATE', message: expect.stringContaining('se rouvrir') })
    expect(await test.refused('updates.install', undefined)).toMatchObject({ code: 'INVALID_STATE' })
    expect(test.releases.installs).toBe(1)

    // Next start, in the new version.
    test.app.close()
    const after = openApp(test.paths, test.clock.now, '1.0.1')
    unwrap(await after.app.dispatch('auth.login', { username: 'amira', password: 'jasmin-de-nuit' }, WINDOW))
    expect(unwrap(await after.app.dispatch('sales.list', {}, WINDOW)).entries).toHaveLength(1)
    const { entries } = unwrap(await after.app.dispatch('backups.state', undefined, WINDOW))
    expect(entries.find((e) => e.kind === 'update')).toMatchObject({ isAvailable: true, byName: 'Amira Démo' })
    expect(unwrap(await after.app.dispatch('audit.list', { domain: 'update' }, WINDOW)).entries[0]).toMatchObject({
      action: 'update.started', actorName: 'Amira Démo', before: { version: '1.0.0' }, after: { version: '1.0.1' }
    })
  })

  it('installs nothing when the data cannot be saved', async () => {
    const test = await readyShop()
    fs.rmSync(test.paths.backups, { recursive: true, force: true })
    fs.writeFileSync(test.paths.backups, 'a file where the folder should be')
    const error = await test.refused('updates.install', undefined)
    expect(error).toMatchObject({ code: 'CONFLICT', message: expect.stringContaining("rien n'a été installé") })
    expect(test.releases.installs).toBe(0)
    // Work goes on, and the update can be tried again.
    await test.sell([{ variantId: test.variant(0) }])
    fs.rmSync(test.paths.backups)
    await test.run('updates.install', undefined)
    expect(test.releases.installs).toBe(1)
  })

  it('gives the application back when the installer does not start', async () => {
    const test = await readyShop()
    test.releases.failure.install = new Error('spawn EPERM')
    expect(await test.refused('updates.install', undefined)).toMatchObject({ code: 'CONFLICT', message: expect.stringContaining('reste en place') })
    expect(await state(test)).toMatchObject({ status: 'ready' })
    await test.sell([{ variantId: test.variant(0) }])
    expect(await test.backups()).toHaveLength(1)
  })

  it('is not disturbed by a check that ends meanwhile', async () => {
    const test = await readyShop()
    const { promise, open } = gate()
    test.releases.wait.check = promise
    test.releases.latest = next('1.0.2')
    const check = test.app.checkForUpdate()
    await test.run('updates.install', undefined)
    open()
    await check
    expect(await state(test)).toMatchObject({ status: 'installing', available: { version: '1.0.1' } })
    expect(test.releases.downloads).toEqual(['1.0.1'])
  })

  it('needs the right, whoever asks', async () => {
    const test = await readyShop()
    await employee(test, 'sami', ['sales.create', 'backups.manage', 'settings.manage'], SELLER)
    for (const channel of ['updates.state', 'updates.check', 'updates.install'] as const) {
      expect(await test.refused(channel, undefined, SELLER)).toMatchObject({ code: 'FORBIDDEN' })
    }
    // The way in for a broken computer is closed as long as the shop works.
    for (const channel of ['recovery.updateState', 'recovery.checkUpdate', 'recovery.installUpdate'] as const) {
      expect(await test.refused(channel, undefined, SELLER)).toMatchObject({ code: 'INVALID_STATE' })
    }
    expect(test.releases.installs).toBe(0)
  })
})

describe('when the data cannot be opened', () => {
  it('a data change that fails can still be corrected by the next version', async () => {
    const first = await shop(['Musk Velvet'])
    first.app.close()
    const broken = { ...first.paths, migrations: withExtraMigration(tempPaths().root, 'INSERT INTO nowhere VALUES (1);') }
    const stuck = openApp(broken, first.clock.now, '1.0.1')
    expect(unwrap(await stuck.app.dispatch('app.state', undefined, WINDOW)).status).toBe('migration_failed')
    stuck.releases.latest = next('1.0.2')
    unwrap(await stuck.app.dispatch('recovery.checkUpdate', undefined, WINDOW))
    await stuck.app.checkForUpdate()
    expect(unwrap(await stuck.app.dispatch('recovery.updateState', undefined, WINDOW))).toMatchObject({ status: 'ready' })
    unwrap(await stuck.app.dispatch('recovery.installUpdate', undefined, WINDOW))
    expect(stuck.releases.installs).toBe(1)
    stuck.app.close()

    const fixed = openApp(first.paths, first.clock.now, '1.0.2')
    expect(unwrap(await fixed.app.dispatch('app.state', undefined, WINDOW)).status).toBe('ready')
  })
})

it('a copy started from the sources says that it cannot update', async () => {
  const { updateService } = await import('@core/app/updates')
  const { silentLogger } = await import('@core/app/logger')
  const service = updateService(null, '1.0.0', () => new Date(), silentLogger)
  await service.check()
  expect(service.state()).toMatchObject({ status: 'unsupported' })
  await expect(service.install(async () => undefined)).rejects.toMatchObject({ code: 'INVALID_STATE' })
})
