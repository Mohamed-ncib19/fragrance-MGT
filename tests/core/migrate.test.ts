import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { connect } from '@core/db/connection'
import { migrate, schemaVersion } from '@core/db/migrate'
import { financeFigures } from '@core/services/figures'
import { MIGRATIONS, OWNER, WINDOW, configuredApp, openApp, tempPaths, unwrap, withExtraMigration } from './helpers'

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

  it('upgrades a 0.1.0 database without losing anything', async () => {
    const paths = tempPaths()
    fs.mkdirSync(paths.dataDir, { recursive: true })
    const old = path.join(paths.root, 'migrations-0.1.0')
    fs.cpSync(MIGRATIONS, old, { recursive: true })
    const journalFile = path.join(old, 'meta', '_journal.json')
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'))
    journal.entries = journal.entries.slice(0, 2)
    fs.writeFileSync(journalFile, JSON.stringify(journal))

    const db = connect(paths.database)
    migrate(db.sqlite, { migrationsDir: old, backupsDir: paths.backups, now: new Date() })
    db.sqlite.exec(`
      insert into business_settings (id, name, phone, address, email, tax_id, currency, language, date_format, receipt_width, receipt_header, receipt_footer, auto_backup, low_stock_default, updated_at)
        values (1, 'Boutique 0.1.0 (démo)', '', '', '', '', 'TND', 'fr', 'dd/MM/yyyy', '80mm', '', '', 'daily', 5, 0);
      insert into roles (id, name, name_key, description, is_system, grants_all, created_at, updated_at) values (1, 'Administrateur', 'administrateur', '', 1, 1, 0, 0);
      insert into users (id, full_name, username, password_hash, role_id, is_owner, is_active, must_change_password, created_at, updated_at)
        values (1, 'Amira Démo', 'amira', 'x', 1, 1, 1, 0, 0, 0);
      insert into setup_state (id, updated_at, completed_at) values (1, 1798100000000, 1798100000000);
      insert into audit_logs (at, action, actor_id, actor_name) values (0, 'setup.completed', 1, 'Amira Démo');`)
    db.close()

    const { app } = openApp(paths)
    const state = unwrap(await app.dispatch('app.state', undefined, WINDOW))
    expect(state).toMatchObject({ status: 'ready', boutique: { name: 'Boutique 0.1.0 (démo)' } })
    app.close()
    expect(fs.readdirSync(paths.backups)).toHaveLength(1)
    const after = connect(paths.database)
    expect(after.sqlite.prepare('select discount_max_percent, discount_scope, refund_max_days from business_settings').get()).toEqual({
      discount_max_percent: 0, discount_scope: 'both', refund_max_days: null
    })
    expect(after.sqlite.prepare('select count(*) as n from audit_logs').get()).toEqual({ n: 1 })
    expect(after.sqlite.prepare('select count(*) as n from bottle_sizes').get()).toEqual({ n: 3 })
    after.close()
  })

  it('upgrades the first published version: same accounts, guide still to be shown', async () => {
    const paths = tempPaths()
    fs.mkdirSync(paths.dataDir, { recursive: true })
    const old = path.join(paths.root, 'migrations-published')
    fs.cpSync(MIGRATIONS, old, { recursive: true })
    const journalFile = path.join(old, 'meta', '_journal.json')
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'))
    journal.entries = journal.entries.slice(0, 7)
    fs.writeFileSync(journalFile, JSON.stringify(journal))

    const db = connect(paths.database)
    migrate(db.sqlite, { migrationsDir: old, backupsDir: paths.backups, now: new Date() })
    db.sqlite.exec(`
      insert into roles (id, name, name_key, description, is_system, grants_all, created_at, updated_at) values (1, 'Administrateur', 'administrateur', '', 1, 1, 0, 0);
      insert into users (id, full_name, username, password_hash, role_id, is_owner, is_active, must_change_password, created_at, updated_at)
        values (1, 'Amira Démo', 'amira', 'x', 1, 1, 1, 0, 0, 0);
      insert into products (id, code, name, name_key, brand, description, loyalty_eligible, is_active, created_at, updated_at) values (1, 'P001', 'Musk Velvet', 'musk velvet', '', '', 1, 1, 0, 0);
      insert into suppliers (id, name, name_key, phone, notes) values (1, 'Essences Démo', 'essences demo', '', '');`)
    migrate(db.sqlite, { migrationsDir: MIGRATIONS, backupsDir: paths.backups, now: new Date() })
    expect(fs.readdirSync(paths.backups)).toHaveLength(1)
    // Nothing is deleted by the update, and a name is still used only once.
    for (const [table, n] of [['products', 1], ['suppliers', 1], ['bottle_sizes', 3]] as const) {
      expect(db.sqlite.prepare(`select count(*) as n from ${table} where deleted_at is null`).get()).toEqual({ n })
    }
    expect(() => db.sqlite.exec("insert into suppliers (name, name_key, phone, notes) values ('x', 'essences demo', '', '')")).toThrow(/UNIQUE/)
    expect(db.sqlite.prepare('select username, password_hash, guide_seen_at from users').all()).toEqual([{ username: 'amira', password_hash: 'x', guide_seen_at: null }])
    db.close()
  })

  it.each([
    ['in use since 0.3.0', "is_active = 1, reward_limit = 'any', updated_at = 5", 0, 1],
    ['never touched', 'updated_at = 0', 0, 0],
    ['renamed by the owner', "name = 'Quatre parfums différents', updated_at = 5", 1, 0]
  ])('lets any bottle count under the first loyalty rule, %s', (_name, state, distinct, traces) => {
    const paths = tempPaths()
    fs.mkdirSync(paths.dataDir, { recursive: true })
    const old = path.join(paths.root, 'migrations-0.3.0')
    fs.cpSync(MIGRATIONS, old, { recursive: true })
    const journalFile = path.join(old, 'meta', '_journal.json')
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'))
    journal.entries = journal.entries.slice(0, 9)
    fs.writeFileSync(journalFile, JSON.stringify(journal))

    const db = connect(paths.database)
    migrate(db.sqlite, { migrationsDir: old, backupsDir: paths.backups, now: new Date() })
    db.sqlite.exec(`update loyalty_rules set ${state}`)
    const before = db.sqlite.prepare('select * from loyalty_rules').get() as Record<string, unknown>
    migrate(db.sqlite, { migrationsDir: MIGRATIONS, backupsDir: paths.backups, now: new Date() })
    // Nothing else of the rule moves, and what the update changed is written down.
    expect(db.sqlite.prepare('select * from loyalty_rules').get()).toEqual({ ...before, distinct_perfumes: distinct, reward_in_selection: 0, stacks: 1 })
    const logs = db.sqlite.prepare('select action, actor_id, actor_name, entity_type, entity_id, before, after from audit_logs').all()
    expect(logs).toEqual(Array(traces).fill({
      action: 'loyalty.rule_updated', actor_id: null, actor_name: 'Mise à jour', entity_type: 'loyalty_rule', entity_id: 1,
      before: '{"differents":true}', after: '{"differents":false}'
    }))
    db.close()
  })

  it('upgrades 0.4.0: nothing moves, no WhatsApp number is known, everything stays on and a deleted number is free again', () => {
    const paths = tempPaths()
    fs.mkdirSync(paths.dataDir, { recursive: true })
    const old = path.join(paths.root, 'migrations-0.4.0')
    fs.cpSync(MIGRATIONS, old, { recursive: true })
    const journalFile = path.join(old, 'meta', '_journal.json')
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'))
    journal.entries = journal.entries.slice(0, 11)
    fs.writeFileSync(journalFile, JSON.stringify(journal))

    const db = connect(paths.database)
    migrate(db.sqlite, { migrationsDir: old, backupsDir: paths.backups, now: new Date() })
    db.sqlite.exec(`
      insert into customers (id, full_name, phone, phone_key, email, notes, is_active, created_at, updated_at) values (1, 'Sarah Démo', '98 123 456', '98123456', '', 'Oud', 1, 5, 6);
      insert into business_settings (id, name, phone, address, email, tax_id, currency, language, date_format, receipt_width, receipt_header, receipt_footer, auto_backup, backup_folder, low_stock_default, updated_at)
        values (1, 'Misk (démo)', '', '', '', '', 'TND', 'fr', 'dd/MM/yyyy', '80mm', '', '', 'daily', 'E:/copies', 5, 7);`)
    const read = (table: string) => db.sqlite.prepare(`select * from ${table}`).get() as Record<string, unknown>
    const [customer, settings] = [read('customers'), read('business_settings')]
    migrate(db.sqlite, { migrationsDir: MIGRATIONS, backupsDir: paths.backups, now: new Date() })
    expect(read('customers')).toEqual({ ...customer, deleted_at: null })
    expect(read('business_settings')).toEqual({ ...settings, whatsapp_phone: '', disabled_features: '[]', cash_since: null })
    const again = db.sqlite.prepare("insert into customers (full_name, phone, phone_key, email, notes, is_active, created_at, updated_at) values ('Autre Démo', '98 123 456', '98123456', '', '', 1, 8, 8)")
    expect(() => again.run()).toThrow(/UNIQUE/)
    db.sqlite.exec('update customers set deleted_at = 7 where id = 1')
    again.run()
    expect(fs.readdirSync(paths.backups)).toHaveLength(1)
    db.close()
  })

  it('keeps the sales of the version without finances, and counts them', async () => {
    const paths = tempPaths()
    fs.mkdirSync(paths.dataDir, { recursive: true })
    const old = path.join(paths.root, 'migrations-before-finance')
    fs.cpSync(MIGRATIONS, old, { recursive: true })
    const journalFile = path.join(old, 'meta', '_journal.json')
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'))
    journal.entries = journal.entries.slice(0, 4)
    fs.writeFileSync(journalFile, JSON.stringify(journal))

    const db = connect(paths.database)
    migrate(db.sqlite, { migrationsDir: old, backupsDir: paths.backups, now: new Date() })
    db.sqlite.exec(`
      insert into roles (id, name, name_key, description, is_system, grants_all, created_at, updated_at) values (1, 'Administrateur', 'administrateur', '', 1, 1, 0, 0);
      insert into users (id, full_name, username, password_hash, role_id, is_owner, is_active, must_change_password, created_at, updated_at)
        values (1, 'Amira Démo', 'amira', 'x', 1, 1, 1, 0, 0, 0);
      insert into products (id, code, name, name_key, brand, description, loyalty_eligible, is_active, created_at, updated_at) values (1, 'P001', 'Musk', 'musk', '', '', 1, 1, 0, 0);
      insert into product_variants (id, product_id, size_id, price_millimes, is_active) values (1, 1, 1, 45000, 1);
      insert into sales (id, client_ref, number, user_id, at, business_date, subtotal_millimes, discount_millimes, rewards_millimes, total_millimes)
        values (1, 'a', '2026-000001', 1, 1, '2026-12-24', 90000, 0, 0, 90000);
      insert into sale_items (id, sale_id, variant_id, product_id, product_name, volume_milli, unit_price_millimes, quantity, gross_millimes, discount_millimes, net_millimes, is_reward)
        values (1, 1, 1, 1, 'Musk', 30000, 45000, 2, 90000, 0, 90000, 0);
      insert into payments (sale_id, method, direction, amount_millimes, received_millimes, at, business_date, user_id) values (1, 'cash', 'in', 90000, 90000, 1, '2026-12-24', 1);`)
    migrate(db.sqlite, { migrationsDir: MIGRATIONS, backupsDir: paths.backups, now: new Date() })
    expect(fs.readdirSync(paths.backups)).toHaveLength(1)
    const range = { from: '2026-12-01', to: '2026-12-31' }
    expect(financeFigures(db.orm, range)).toMatchObject({ saleCount: 1, revenueMillimes: 90_000, vatMillimes: 0, uncostedBottles: 2, netProfitMillimes: null })
    db.sqlite.exec("insert into variant_costs (variant_id, cost_millimes, effective_from, at, user_id) values (1, 12000, '1970-01-01', 1, 1)")
    expect(financeFigures(db.orm, range)).toMatchObject({ costMillimes: 24_000, netProfitMillimes: 66_000 })
    db.close()
  })
})
