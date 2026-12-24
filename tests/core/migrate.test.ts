import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { connect } from '@core/db/connection'
import { migrate, schemaVersion } from '@core/db/migrate'
import { MIGRATIONS, OWNER, WINDOW, configuredApp, openApp, tempPaths, unwrap } from './helpers'

/** Copy of the shipped migrations plus one more, as a future version would have. */
function withExtraMigration(root: string, sql: string): string {
  const dir = path.join(root, 'migrations')
  fs.cpSync(MIGRATIONS, dir, { recursive: true })
  const journalFile = path.join(dir, 'meta', '_journal.json')
  const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'))
  journal.entries.push({ idx: journal.entries.length, version: '6', when: 4_000_000_000_000, tag: '9999_next', breakpoints: true })
  fs.writeFileSync(journalFile, JSON.stringify(journal))
  fs.writeFileSync(path.join(dir, '9999_next.sql'), sql)
  return dir
}

describe('migrations', () => {
  it('run once and match the application schema', () => {
    const paths = tempPaths()
    fs.mkdirSync(paths.dataDir, { recursive: true })
    const db = connect(paths.database)
    const options = { migrationsDir: MIGRATIONS, backupsDir: paths.backups, now: new Date() }
    const first = migrate(db.sqlite, options)
    expect(first.applied).toBeGreaterThan(0)
    expect(first.safetyCopy).toBeNull()
    expect(migrate(db.sqlite, options)).toEqual({ applied: 0, safetyCopy: null })
    expect(schemaVersion(db.sqlite)).toBe(first.applied)
    expect(db.sqlite.pragma('foreign_keys', { simple: true })).toBe(1)
    db.close()
  })

  it('copy the data before changing an existing database', async () => {
    const { app, paths } = await configuredApp()
    app.close()
    const next = { ...paths, migrations: withExtraMigration(paths.root, 'create table future (id integer primary key);') }
    const test = openApp(next)
    expect(unwrap(await test.app.dispatch('app.state', undefined, WINDOW)).status).toBe('ready')
    unwrap(await test.app.dispatch('auth.login', OWNER, WINDOW))

    const [copy] = fs.readdirSync(paths.backups)
    const saved = new Database(path.join(paths.backups, copy!), { readonly: true })
    expect(saved.prepare('select username from users').pluck().get()).toBe('amira')
    expect(saved.prepare("select count(*) from sqlite_master where name = 'future'").pluck().get()).toBe(0)
    saved.close()
  })

  it.each([
    ['a failing statement', 'create table future (id integer primary key);--> statement-breakpoint\ninsert into nowhere values (1);'],
    ['a broken reference', "update users set role_id = 12345;"]
  ])('leave the data untouched after %s', async (_name, sql) => {
    const { app, paths } = await configuredApp()
    app.close()
    const failed = openApp({ ...paths, migrations: withExtraMigration(paths.root, sql) })
    expect(unwrap(await failed.app.dispatch('app.state', undefined, WINDOW)).status).toBe('migration_failed')
    failed.app.close()

    const previous = openApp(paths)
    expect(unwrap(await previous.app.dispatch('app.state', undefined, WINDOW)).status).toBe('ready')
    unwrap(await previous.app.dispatch('auth.login', OWNER, WINDOW))
  })
})

describe('database protections', () => {
  it('refuse to rewrite the audit log', async () => {
    const { app, paths } = await configuredApp()
    app.close()
    const raw = new Database(paths.database)
    expect(raw.prepare('select count(*) from audit_logs').pluck().get()).toBe(1)
    expect(() => raw.exec("update audit_logs set actor_name = 'x'")).toThrow(/append-only/)
    expect(() => raw.exec('delete from audit_logs')).toThrow(/append-only/)
    raw.close()
  })

  it('refuse a second owner or a deactivated owner', async () => {
    const { app, paths } = await configuredApp()
    app.close()
    const raw = new Database(paths.database)
    expect(() => raw.exec('update users set is_active = 0 where is_owner = 1')).toThrow(/CHECK/)
    expect(() =>
      raw.exec(`insert into users (full_name, username, password_hash, role_id, is_owner, is_active, must_change_password, created_at, updated_at)
                values ('B', 'b', 'x', 1, 1, 1, 0, 0, 0)`)
    ).toThrow(/UNIQUE/)
    raw.close()
  })
})
