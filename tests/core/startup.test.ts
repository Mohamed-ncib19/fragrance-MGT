import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { OWNER, WINDOW, configuredApp, openApp, setupInput, tempPaths, unwrap } from './helpers'

const state = async (test: ReturnType<typeof openApp>) => unwrap(await test.app.dispatch('app.state', undefined, WINDOW))

describe('first launch', () => {
  it('offers the wizard on a new machine', async () => {
    expect((await state(openApp())).status).toBe('fresh')
  })

  it('resumes an interrupted setup without ever storing the password', async () => {
    const paths = tempPaths()
    const first = openApp(paths)
    unwrap(
      await first.app.dispatch(
        'setup.saveDraft',
        {
          step: 1,
          boutique: { name: 'Misk (démo)' },
          // A password sent by mistake must be dropped by the schema.
          admin: { fullName: 'Amira', username: 'amira', password: 'secret-visible' } as never,
          preferences: {}
        },
        WINDOW
      )
    )
    first.app.close()
    expect(fs.readFileSync(paths.database).includes('secret-visible')).toBe(false)

    const resumed = await state(openApp(paths))
    expect(resumed.status).toBe('setup_in_progress')
    expect(resumed.draft).toMatchObject({ step: 1, boutique: { name: 'Misk (démo)' }, admin: { username: 'amira' } })
  })

  it('configures once, then goes to login', async () => {
    const test = await configuredApp()
    const after = await state(test)
    expect(after.status).toBe('ready')
    expect(after.boutique?.name).toBe('Misk Fragrance (démo)')

    const again = await test.app.dispatch('setup.complete', setupInput(), WINDOW)
    expect(again).toMatchObject({ ok: false, error: { code: 'INVALID_STATE' } })
    expect(await test.app.dispatch('setup.saveDraft', { step: 0, boutique: {}, admin: {}, preferences: {} }, WINDOW))
      .toMatchObject({ ok: false })
  })

  it('creates one owner when the last button is clicked twice', async () => {
    const test = openApp()
    const results = await Promise.all([
      test.app.dispatch('setup.complete', setupInput(), WINDOW),
      test.app.dispatch('setup.complete', setupInput(), WINDOW)
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    unwrap(await test.app.dispatch('auth.login', OWNER, WINDOW))
    expect(unwrap(await test.app.dispatch('users.list', undefined, WINDOW))).toHaveLength(1)
  })

  it('leaves nothing behind when the final step fails', async () => {
    const test = openApp()
    const input = setupInput()
    input.boutique.logoId = 999
    expect(await test.app.dispatch('setup.complete', input, WINDOW)).toMatchObject({ ok: false })
    expect((await state(test)).status).toBe('fresh')
    unwrap(await test.app.dispatch('setup.complete', setupInput(), WINDOW))
  })

  it('names the invalid fields', async () => {
    const input = setupInput()
    input.boutique.name = '  '
    input.admin.password = 'court'
    const result = await openApp().app.dispatch('setup.complete', input, WINDOW)
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION', fields: { 'boutique.name': expect.any(String), 'admin.password': expect.any(String) } }
    })
  })
})

describe('later launches', () => {
  it('keeps the data', async () => {
    const { app, paths } = await configuredApp()
    app.close()
    const again = openApp(paths)
    expect((await state(again)).status).toBe('ready')
    unwrap(await again.app.dispatch('auth.login', OWNER, WINDOW))
  })

  it('never recreates a database that disappeared', async () => {
    const { app, paths } = await configuredApp()
    app.close()
    fs.renameSync(paths.database, `${paths.database}.moved`)

    const broken = openApp(paths)
    expect((await state(broken)).status).toBe('database_missing')
    expect(fs.existsSync(paths.database)).toBe(false)
    expect(await broken.app.dispatch('setup.complete', setupInput(), WINDOW)).toMatchObject({ ok: false })
    expect(await broken.app.dispatch('auth.login', OWNER, WINDOW)).toMatchObject({ ok: false })

    fs.renameSync(`${paths.database}.moved`, paths.database)
    expect(unwrap(await broken.app.dispatch('recovery.retry', undefined, WINDOW)).status).toBe('ready')
  })

  it.each([
    ['garbage', Buffer.from('not a database at all'.repeat(400))],
    ['an empty file', Buffer.alloc(0)]
  ])('reports %s as corrupt and does not touch it', async (_name, content) => {
    const { app, paths } = await configuredApp()
    app.close()
    fs.rmSync(`${paths.database}-wal`, { force: true })
    fs.rmSync(`${paths.database}-shm`, { force: true })
    fs.writeFileSync(paths.database, content)
    expect((await state(openApp(paths))).status).toBe('database_corrupt')
    expect(fs.readFileSync(paths.database).equals(content)).toBe(true)
  })

  it('starts again only on explicit confirmation, and keeps the old files', async () => {
    const { app, paths } = await configuredApp()
    app.close()
    const broken = Buffer.from('damaged'.repeat(1000))
    fs.writeFileSync(paths.database, broken)
    const test = openApp(paths)

    expect(await test.app.dispatch('recovery.startFresh', { confirmation: 'oui' as never }, WINDOW))
      .toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    const next = unwrap(await test.app.dispatch('recovery.startFresh', { confirmation: 'NOUVELLE BASE' }, WINDOW))
    expect(next.status).toBe('fresh')

    const kept = fs.readdirSync(paths.dataDir).find((name) => name.startsWith('ancienne-base-'))
    expect(fs.readFileSync(path.join(paths.dataDir, kept!, 'misk.sqlite')).equals(broken)).toBe(true)
  })

  it('refuses a database written by a newer version, and never sets it aside', async () => {
    const { app, paths } = await configuredApp()
    app.close()
    const raw = new Database(paths.database)
    raw.prepare('insert into __drizzle_migrations (hash, created_at) values (?, ?)').run('future', 99_999_999_999_999)
    raw.close()
    const test = openApp(paths)
    expect((await state(test)).status).toBe('database_too_new')
    expect(await test.app.dispatch('recovery.startFresh', { confirmation: 'NOUVELLE BASE' }, WINDOW))
      .toMatchObject({ ok: false })
    expect(fs.existsSync(paths.database)).toBe(true)
  })

  it('does not offer recovery actions when everything is fine', async () => {
    const test = await configuredApp()
    expect(await test.app.dispatch('recovery.startFresh', { confirmation: 'NOUVELLE BASE' }, WINDOW))
      .toMatchObject({ ok: false, error: { code: 'INVALID_STATE' } })
  })
})
