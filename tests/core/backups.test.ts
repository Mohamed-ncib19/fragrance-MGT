import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as yauzl from 'yauzl'
import * as yazl from 'yazl'
import { KEPT_AUTOMATIC, isOutside } from '@core/services/backups'
import type { BackupPreview } from '@shared/types'
import { OWNER, WINDOW, employee, openApp, ref, shop, tempPaths, unwrap, withExtraMigration, type TestApp } from './helpers'

const DAY = 86_400_000
const SELLER = 2
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('photo de test')])

afterEach(() => void vi.restoreAllMocks())

/** A shop with a picture and one sale, able to save its backups in `outside`. */
async function savedShop() {
  const test = await shop(['Musk Velvet', 'Royal Oud'])
  const outside = path.join(tempPaths().root, 'OneDrive')
  fs.mkdirSync(outside)
  const image = path.join(outside, 'photo.png')
  fs.writeFileSync(image, PNG)
  test.desktop.image = image
  const logo = await test.run('settings.pickLogo', undefined)
  const { logo: _logo, ...settings } = await test.run('settings.get', undefined)
  await test.run('settings.update', { ...settings, logoId: logo!.id })
  fs.rmSync(image)

  const sell = () => test.sell([{ variantId: test.variant(0) }])
  const count = async (): Promise<number> => (await test.run('sales.list', {})).entries.length
  const save = async (name = 'copie.miskbackup'): Promise<string> => {
    test.desktop.saveTo = path.join(outside, name)
    await test.run('backups.create', undefined)
    return test.desktop.saveTo
  }
  const choose = async (file: string): Promise<BackupPreview> => {
    test.desktop.backup = file
    return (await test.run('backups.pick', undefined))!
  }
  const signIn = () => test.run('auth.login', OWNER)
  const restore = async (file: string) => {
    const { token } = await choose(file)
    const state = await test.run('backups.restore', { token, password: OWNER.password })
    await signIn()
    return state
  }
  await sell()
  return { ...test, outside, sell, count, save, choose, restore, signIn }
}

async function unzip(file: string): Promise<Map<string, Buffer>> {
  const zip = await yauzl.openPromise(file)
  const entries = new Map<string, Buffer>()
  for await (const entry of zip.eachEntry()) {
    entries.set(entry.fileName, Buffer.concat(await (await zip.openReadStreamPromise(entry)).toArray()))
  }
  return entries
}

async function zipTo(file: string, entries: Map<string, Buffer>, rename: (name: string) => string = (n) => n): Promise<void> {
  const zip = new yazl.ZipFile()
  // Same length on purpose: yazl refuses unsafe names, an attacker would patch the bytes.
  for (const [name, content] of entries) zip.addBuffer(content, name)
  zip.end()
  let bytes = Buffer.concat(await (zip.outputStream as import('node:stream').Readable).toArray())
  for (const name of entries.keys()) {
    const wanted = rename(name)
    if (wanted !== name) bytes = Buffer.from(bytes.toString('latin1').replaceAll(name, wanted), 'latin1')
  }
  fs.writeFileSync(file, bytes)
}

describe('manual backup', () => {
  it('writes one complete file that any ZIP tool can open', async () => {
    const test = await savedShop()
    const file = await test.save()
    const entries = await unzip(file)
    const picture = [...entries.keys()].find((n) => n.startsWith('attachments/'))!
    expect([...entries.keys()].sort()).toEqual([picture, 'database.sqlite', 'manifest.json'].sort())
    expect(entries.get(picture)!.equals(PNG)).toBe(true)
    expect(JSON.parse(entries.get('manifest.json')!.toString())).toMatchObject({
      application: 'misk-fragrance', format: 1, kind: 'manual', boutique: 'Misk Fragrance (démo)', files: [{ name: 'database.sqlite' }, { name: picture }]
    })
    expect(fs.readdirSync(test.outside)).toEqual(['copie.miskbackup'])

    const state = await test.run('backups.state', undefined)
    expect(state.entries).toMatchObject([{ kind: 'manual', fileName: 'copie.miskbackup', byName: 'Amira Démo', isAvailable: true, error: null }])
    expect(state.lastOutsideAt).toBe(state.lastSuccessAt)
    const { entries: audit } = await test.run('audit.list', { domain: 'backup' })
    expect(audit).toMatchObject([{ action: 'backup.created', after: { fichier: 'copie.miskbackup' } }])
  })

  it('does nothing when the dialog is closed, and says why when the place is gone', async () => {
    const test = await savedShop()
    expect(await test.run('backups.create', undefined)).toBeNull()
    test.desktop.saveTo = path.join(test.outside, 'debranchee', 'copie.miskbackup')
    expect((await test.refused('backups.create', undefined)).message).toMatch(/clé USB/)
    expect((await test.run('backups.state', undefined)).entries).toMatchObject([{ kind: 'manual', isAvailable: false, error: expect.stringMatching(/clé USB/) }])
  })

  it('still saves the sales when a picture was lost', async () => {
    const test = await savedShop()
    fs.rmSync(test.paths.attachments, { recursive: true })
    expect([...(await unzip(await test.save())).keys()].sort()).toEqual(['database.sqlite', 'manifest.json'])
  })
})

describe('a copy for WhatsApp', () => {
  it('is kept here, shown beside the conversation, and never taken for one kept elsewhere', async () => {
    const test = await savedShop()
    const { name } = await test.run('backups.whatsapp', { phone: '98 123 456' })
    const file = path.join(test.paths.backups, name)
    expect(name).toMatch(/^Misk .*\.miskbackup$/)
    expect(test.desktop.whatsapp).toEqual(['21698123456'])
    expect(test.desktop.shown).toEqual([file])
    expect(await test.choose(file)).toMatchObject({ sales: 1, missingSales: 0, hasImages: true })

    const state = await test.run('backups.state', undefined)
    expect(state).toMatchObject({ whatsappPhone: '21698123456', lastOutsideAt: null, entries: [{ kind: 'manual', fileName: name, byName: 'Amira Démo' }] })
    const audit = async () => (await test.run('audit.list', { domain: 'backup' })).entries.map((e) => [e.action, e.after])
    const made = ['backup.created', { fichier: name, dossier: test.paths.backups, whatsapp: '21698123456' }]
    expect(await audit()).toEqual([made, ['backup.configured', { whatsapp: '21698123456' }]])

    // The same number again: a second file, and nothing new to write down about the setting.
    const second = await test.run('backups.whatsapp', { phone: '+216 98 123 456' })
    expect(second.name).not.toBe(name)
    expect((await audit()).map(([action]) => action)).toEqual(['backup.created', 'backup.created', 'backup.configured'])
  })

  it('refuses a doubtful number before writing anything', async () => {
    const test = await savedShop()
    expect((await test.refused('backups.whatsapp', { phone: '98 123' })).fields).toEqual({ phone: expect.stringMatching(/Numéro invalide/) })
    expect(test.desktop.whatsapp).toEqual([])
    expect((await test.run('backups.state', undefined)).entries).toEqual([])
  })

  it('stays usable when the browser does not open', async () => {
    const test = await savedShop()
    test.desktop.browser = false
    expect((await test.refused('backups.whatsapp', { phone: '98 123 456' })).message).toMatch(/est prête/)
    expect((await test.run('backups.state', undefined)).entries).toMatchObject([{ isAvailable: true, error: null }])
  })

  it('leaves the number out of the general settings, and keeps it through a restoration', async () => {
    const test = await savedShop()
    const file = await test.save()
    await test.run('backups.whatsapp', { phone: '98 123 456' })
    expect(await test.run('settings.get', undefined)).not.toHaveProperty('whatsappPhone')
    await test.restore(file)
    expect(await test.run('backups.state', undefined)).toMatchObject({ whatsappPhone: '21698123456' })
  })
})

describe('a file dropped on the window', () => {
  it('goes through the same checks as a chosen one', async () => {
    const test = await savedShop()
    const file = await test.save()
    await test.sell()
    const preview = (await test.run('backups.drop', { path: file }))!
    expect(preview).toMatchObject({ fileName: 'copie.miskbackup', sales: 1, missingSales: 1 })
    expect(await test.refused('backups.restore', { token: preview.token, password: 'faux' })).toMatchObject({ code: 'VALIDATION' })
    await test.run('backups.restore', { token: preview.token, password: OWNER.password })
    await test.signIn()
    expect(await test.count()).toBe(1)
  })

  it('is refused when it is a folder, something else, or not on this computer', async () => {
    const test = await savedShop()
    const text = path.join(test.outside, 'liste.txt')
    fs.writeFileSync(text, 'Bonjour')
    for (const file of [test.outside, text]) expect((await test.refused('backups.drop', { path: file })).message).toMatch(/n'est pas une sauvegarde/)
    for (const file of ['', 'copie.miskbackup']) expect((await test.refused('backups.drop', { path: file })).message).toMatch(/pas encore sur cet ordinateur/)
    expect((await test.refused('backups.drop', { path: path.join(test.outside, 'absent.miskbackup') })).message).toMatch(/pas accessible/)
    expect(await test.count()).toBe(1)
  })
})

describe('restoration', () => {
  it('announces what will be lost, then brings back exactly the saved data', async () => {
    const test = await savedShop()
    const file = await test.save()
    test.clock.advance(60_000)
    await test.sell()
    await test.sell()
    fs.rmSync(test.paths.attachments, { recursive: true })

    const preview = await test.choose(file)
    expect(preview).toMatchObject({ boutique: 'Misk Fragrance (démo)', fileName: 'copie.miskbackup', products: 2, sales: 1, missingSales: 2, hasImages: true })
    expect(await test.count()).toBe(3)

    expect(await test.run('backups.restore', { token: preview.token, password: OWNER.password })).toMatchObject({ status: 'ready' })
    // The session belonged to the previous data.
    expect(await test.refused('sales.list', {})).toMatchObject({ code: 'UNAUTHENTICATED' })
    await test.signIn()
    expect(await test.count()).toBe(1)
    expect((await test.run('settings.get', undefined)).logo).toBe(`data:image/png;base64,${PNG.toString('base64')}`)
    expect(fs.existsSync(path.join(test.paths.root, 'temp', 'restauration'))).toBe(false)
    expect(fs.existsSync(`${test.paths.database}.partiel`)).toBe(false)
  })

  it('keeps the replaced data in a safety copy, its trace and the history of backups', async () => {
    const test = await savedShop()
    const file = await test.save()
    await test.sell()
    await test.restore(file)

    const { entries } = await test.run('backups.state', undefined)
    expect(entries.map((e) => e.kind)).toEqual(['restore', 'manual'])
    const { entries: audit } = await test.run('audit.list', { domain: 'backup' })
    expect(audit[0]).toMatchObject({
      action: 'backup.restored', actorName: 'Amira Démo', after: { fichier: 'copie.miskbackup', sauvegarde_de_securite: entries[0]!.fileName }
    })

    // Changing one's mind: the safety copy is an ordinary backup.
    const safety = await test.run('backups.preview', { id: entries[0]!.id })
    expect(safety).toMatchObject({ sales: 2, missingSales: 0 })
    await test.run('backups.restore', { token: safety.token, password: OWNER.password })
    await test.signIn()
    expect(await test.count()).toBe(2)
  })

  it('keeps today\'s way of saving, not the one of that time', async () => {
    const test = await savedShop()
    const file = await test.save()
    test.desktop.folder = test.outside
    await test.run('backups.pickFolder', undefined)
    await test.run('backups.configure', { autoBackup: 'weekly' })
    await test.restore(file)
    expect(await test.run('backups.state', undefined)).toMatchObject({ autoBackup: 'weekly', folder: test.outside })
  })

  it('asks for the password, and for the backup that was shown', async () => {
    const test = await savedShop()
    const { token } = await test.choose(await test.save())
    await test.sell()
    expect(await test.refused('backups.restore', { token, password: 'faux' })).toMatchObject({ code: 'VALIDATION', fields: { password: expect.any(String) } })
    expect(await test.refused('backups.restore', { token: ref(), password: OWNER.password })).toMatchObject({ code: 'NOT_FOUND' })
    expect(await test.count()).toBe(2)
  })

  it('refuses every other operation while it works', async () => {
    const test = await savedShop()
    const { token } = await test.choose(await test.save())
    let isDone = false
    const restoring = test.run('backups.restore', { token, password: OWNER.password }).finally(() => (isDone = true))
    const answers = new Set<string>()
    while (!isDone) {
      const result = await test.app.dispatch('sales.list', {}, WINDOW)
      answers.add(result.ok ? 'ok' : result.error.code)
      await new Promise((resolve) => setTimeout(resolve, 2))
    }
    await restoring
    expect(answers).toContain('INVALID_STATE')
    expect(answers).not.toContain('INTERNAL')
  })
})

describe('a backup that cannot be trusted', () => {
  const refuse = async (test: Awaited<ReturnType<typeof savedShop>>, file: string, message: RegExp) => {
    test.desktop.backup = file
    expect((await test.refused('backups.pick', undefined)).message).toMatch(message)
    expect(await test.count()).toBe(1)
  }

  it('is refused when cut short, altered or of another kind', async () => {
    const test = await savedShop()
    const good = fs.readFileSync(await test.save())
    const file = path.join(test.outside, 'autre.miskbackup')
    fs.writeFileSync(file, good.subarray(0, Math.floor(good.length / 2)))
    await refuse(test, file, /endommagée/)

    const altered = Buffer.from(good)
    altered[Math.floor(good.length / 2)]! ^= 0xff
    fs.writeFileSync(file, altered)
    await refuse(test, file, /endommagée/)

    fs.writeFileSync(file, 'Bonjour, ceci est un texte.')
    await refuse(test, file, /n'est pas une sauvegarde/)
    fs.writeFileSync(file, '')
    await refuse(test, file, /n'est pas une sauvegarde/)
    await zipTo(file, new Map([['manifest.json', Buffer.from('{"application":"autre"}')]]))
    await refuse(test, file, /n'est pas une sauvegarde/)
    await refuse(test, path.join(test.outside, 'absent.miskbackup'), /clé USB/)
  })

  it('cannot write outside its folder nor smuggle a file', async () => {
    const test = await savedShop()
    const entries = await unzip(await test.save())
    const file = path.join(test.outside, 'piege.miskbackup')
    const picture = [...entries.keys()].find((n) => n.startsWith('attachments/'))!

    await zipTo(file, entries, (name) => (name === picture ? `../../../../${name.slice(12)}` : name))
    await refuse(test, file, /endommagée/)
    await zipTo(file, new Map([...entries, ['bonus.exe', Buffer.from('MZ')]]))
    await refuse(test, file, /endommagée/)
    await zipTo(file, new Map([...entries, [picture, Buffer.from('une autre image')]]))
    await refuse(test, file, /endommagée/)
    entries.delete(picture)
    await zipTo(file, entries)
    await refuse(test, file, /endommagée/)
  })

  it('is refused when its content is valid but not what the manifest describes', async () => {
    const test = await savedShop()
    const entries = await unzip(await test.save())
    const file = path.join(test.outside, 'retouche.miskbackup')

    const database = path.join(test.outside, 'retouche.sqlite')
    fs.writeFileSync(database, entries.get('database.sqlite')!)
    new Database(database).exec("update users set full_name = 'Autre propriétaire'").close()
    await zipTo(file, new Map([...entries, ['database.sqlite', fs.readFileSync(database)]]))
    await refuse(test, file, /endommagée/)

    // Declared correctly in the manifest, but nothing a backup may contain.
    const program = Buffer.from('MZ')
    const manifest = JSON.parse(entries.get('manifest.json')!.toString())
    manifest.files.push({ name: 'bonus.exe', size: 2, sha256: createHash('sha256').update(program).digest('hex') })
    await zipTo(file, new Map([...entries, ['manifest.json', Buffer.from(JSON.stringify(manifest))], ['bonus.exe', program]]))
    await refuse(test, file, /endommagée/)
  })

  it('is refused when it comes from a newer version', async () => {
    const test = await savedShop()
    const source = await test.save()
    const entries = await unzip(source)
    const file = path.join(test.outside, 'futur.miskbackup')
    await zipTo(file, new Map([...entries, ['manifest.json', Buffer.from(JSON.stringify({ application: 'misk-fragrance', format: 2 }))]]))
    await refuse(test, file, /plus récente/)

    const database = path.join(test.outside, 'futur.sqlite')
    fs.writeFileSync(database, entries.get('database.sqlite')!)
    const raw = new Database(database)
    raw.prepare('insert into __drizzle_migrations (hash, created_at) values (?, ?)').run('future', 99_999_999_999_999)
    raw.close()
    await refuse(test, database, /plus récente/)

    const foreign = path.join(test.outside, 'autre.sqlite')
    new Database(foreign).exec('create table recettes (id integer)').close()
    await refuse(test, foreign, /n'est pas une sauvegarde/)
  })
})

describe('a restoration that fails', () => {
  it('changes nothing when the current data cannot be saved first', async () => {
    const test = await savedShop()
    const { token } = await test.choose(await test.save())
    await test.sell()
    fs.rmSync(test.paths.backups, { recursive: true, force: true })
    fs.writeFileSync(test.paths.backups, 'un fichier à la place du dossier')
    expect((await test.refused('backups.restore', { token, password: OWNER.password })).message).toMatch(/n'ont pas changé/)
    expect(await test.count()).toBe(2)
  })

  it.each(['the rename is refused', 'the restored file turns out unreadable'])('brings the current data back when %s', async (reason) => {
    const test = await savedShop()
    const { token } = await test.choose(await test.save())
    await test.sell()
    const rename = fs.renameSync
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (to === test.paths.database && String(from).includes('restauration') && !String(from).includes('precedente')) {
        if (reason === 'the rename is refused') throw Object.assign(new Error('refused'), { code: 'EXDEV' })
        fs.writeFileSync(from, 'illisible'.repeat(1000))
      }
      rename(from, to)
    })
    expect((await test.refused('backups.restore', { token, password: OWNER.password })).message).toMatch(/n'ont pas changé/)
    // Still signed in, on the same data.
    expect(await test.count()).toBe(2)
    await test.sell()
  })
})

describe('without usable data on this computer', () => {
  const recover = async (test: TestApp, file: string, from: 'recovery' | 'setup') => {
    test.desktop.backup = file
    const preview = unwrap(await test.app.dispatch(`${from}.pickBackup`, undefined, WINDOW))!
    expect(preview.missingSales).toBeNull()
    return unwrap(await test.app.dispatch(`${from}.restore`, { token: preview.token }, WINDOW))
  }
  const sales = async (test: TestApp) => {
    unwrap(await test.app.dispatch('auth.login', OWNER, WINDOW))
    return unwrap(await test.app.dispatch('sales.list', {}, WINDOW)).entries.length
  }

  it('a new computer starts from a backup instead of the wizard', async () => {
    const first = await savedShop()
    const file = await first.save()
    const second = openApp(tempPaths())
    expect(await recover(second, file, 'setup')).toMatchObject({ status: 'ready', boutique: { name: 'Misk Fragrance (démo)', logo: expect.stringContaining('base64') } })
    expect(await sales(second)).toBe(1)
    // The way in is closed once the boutique exists.
    expect(await second.app.dispatch('setup.pickBackup', undefined, WINDOW)).toMatchObject({ ok: false })
    second.app.close()
    expect(unwrap(await openApp(second.paths).app.dispatch('app.state', undefined, WINDOW)).status).toBe('ready')
  })

  it.each(['damaged', 'missing'])('a %s database is replaced, and what was left of it is kept', async (state) => {
    const first = await savedShop()
    const file = await first.save()
    first.app.close()
    const broken = Buffer.from('abîmée'.repeat(2000))
    if (state === 'damaged') fs.writeFileSync(first.paths.database, broken)
    else fs.rmSync(first.paths.database)

    const test = openApp(first.paths)
    expect(await recover(test, file, 'recovery')).toMatchObject({ status: 'ready' })
    expect(await sales(test)).toBe(1)
    const aside = fs.readdirSync(first.paths.dataDir).filter((n) => n.startsWith('ancienne-base-'))
    expect(aside).toHaveLength(state === 'damaged' ? 1 : 0)
    if (aside[0]) expect(fs.readFileSync(path.join(first.paths.dataDir, aside[0], 'misk.sqlite')).equals(broken)).toBe(true)
  })

  it('never replaces healthy data written by a newer version', async () => {
    const first = await savedShop()
    const file = await first.save()
    first.app.close()
    const raw = new Database(first.paths.database)
    raw.prepare('insert into __drizzle_migrations (hash, created_at) values (?, ?)').run('future', 99_999_999_999_999)
    raw.close()
    const test = openApp(first.paths)
    test.desktop.backup = file
    expect(await test.app.dispatch('recovery.pickBackup', undefined, WINDOW)).toMatchObject({ ok: false, error: { code: 'INVALID_STATE' } })
  })

  it('the copy made before a change of version is listed and can be restored', async () => {
    const first = await savedShop()
    first.app.close()
    const test = openApp({ ...first.paths, migrations: withExtraMigration(first.paths.root, 'create table future (id integer primary key);') })
    const { run } = { run: async (c: 'backups.state') => unwrap(await test.app.dispatch(c, undefined, WINDOW)) }
    expect(await sales(test)).toBe(1)
    const [copy] = (await run('backups.state')).entries
    expect(copy).toMatchObject({ kind: 'migration', isAvailable: true })
    const preview = unwrap(await test.app.dispatch('backups.preview', { id: copy!.id }, WINDOW))
    expect(preview).toMatchObject({ sales: 1, hasImages: false })
    unwrap(await test.app.dispatch('backups.restore', { token: preview.token, password: OWNER.password }, WINDOW))
    expect(await sales(test)).toBe(1)
  })
})

describe('a second place', () => {
  it('counts as outside only when it would survive the loss of the disk', () => {
    const root = 'C:\\Users\\demo\\AppData\\Roaming\\Misk Fragrance'
    for (const folder of ['E:\\', 'e:\\Misk', '\\\\serveur\\partage', 'C:\\Users\\demo\\OneDrive\\Misk', 'C:\\Users\\demo\\Google Drive']) {
      expect(isOutside(folder, root), folder).toBe(true)
    }
    for (const folder of [root, `${root}\\backups`, 'C:\\Sauvegardes', 'c:\\Users\\demo\\Documents']) expect(isOutside(folder, root), folder).toBe(false)
  })

  it('on the same disk is used, but does not reassure', async () => {
    const test = await savedShop()
    test.desktop.folder = tempPaths().root
    await test.run('backups.pickFolder', undefined)
    expect(fs.readdirSync(test.desktop.folder)).toHaveLength(1)
    expect(await test.run('backups.state', undefined)).toMatchObject({ isFolderAvailable: true, isFolderOutside: false, lastOutsideAt: null })
  })
})

describe('automatic backups', () => {
  const automatic = async (test: Awaited<ReturnType<typeof savedShop>>) =>
    (await test.run('backups.state', undefined)).entries.filter((e) => e.kind === 'auto')

  it('run once a day, once a week or never', async () => {
    const test = await savedShop()
    await test.app.runScheduled()
    await test.app.runScheduled()
    expect(await automatic(test)).toHaveLength(1)
    test.clock.advance(DAY)
    await test.app.runScheduled()
    expect(await automatic(test)).toHaveLength(2)

    await test.run('backups.configure', { autoBackup: 'weekly' })
    test.clock.advance(6 * DAY)
    await test.app.runScheduled()
    expect(await automatic(test)).toHaveLength(2)
    test.clock.advance(DAY)
    await test.app.runScheduled()
    expect(await automatic(test)).toHaveLength(3)

    await test.run('backups.configure', { autoBackup: 'off' })
    test.clock.advance(30 * DAY)
    await test.app.runScheduled()
    expect(await automatic(test)).toHaveLength(3)
  })

  it('also go to the chosen folder, at once and then every day', async () => {
    const test = await savedShop()
    test.desktop.folder = test.outside
    await test.run('backups.pickFolder', undefined)
    expect(fs.readdirSync(test.outside)).toEqual([expect.stringMatching(/^Misk auto 2026-12-24 10h00\.miskbackup$/)])
    expect(await automatic(test)).toHaveLength(2)
    expect(await test.run('backups.state', undefined)).toMatchObject({ folder: test.outside, isFolderAvailable: true, lastOutsideAt: expect.any(Number) })

    const [copy] = fs.readdirSync(test.outside)
    expect(await test.choose(path.join(test.outside, copy!))).toMatchObject({ sales: 1 })
  })

  it('report an unplugged disk once a day, and catch up when it comes back', async () => {
    const test = await savedShop()
    test.desktop.folder = test.outside
    await test.run('backups.pickFolder', undefined)
    const away = `${test.outside}-debranche`
    fs.renameSync(test.outside, away)
    test.clock.advance(DAY)
    for (let i = 0; i < 3; i++) await test.app.runScheduled()
    let entries = await automatic(test)
    expect(entries.filter((e) => e.error)).toMatchObject([{ folder: test.outside, error: expect.stringMatching(/clé USB/) }])
    expect(entries.filter((e) => e.folder === test.paths.backups)).toHaveLength(2)
    expect((await test.run('backups.state', undefined)).isFolderAvailable).toBe(false)

    fs.renameSync(away, test.outside)
    await test.app.runScheduled()
    entries = await automatic(test)
    expect(fs.readdirSync(test.outside)).toHaveLength(2)
    expect(entries.filter((e) => e.folder === test.paths.backups)).toHaveLength(2)
  })

  it('refuse the folder of the application and one that cannot be written', async () => {
    const test = await savedShop()
    test.desktop.folder = path.join(test.paths.root, 'data')
    expect(await test.refused('backups.pickFolder', undefined)).toMatchObject({ code: 'VALIDATION' })
    test.desktop.folder = path.join(test.outside, 'absent')
    expect(await test.refused('backups.pickFolder', undefined)).toMatchObject({ code: 'CONFLICT' })
    expect((await test.run('backups.state', undefined)).folder).toBeNull()
  })

  it(`keep the last ${KEPT_AUTOMATIC}, and never delete another file`, async () => {
    const test = await savedShop()
    fs.mkdirSync(test.paths.backups, { recursive: true })
    fs.writeFileSync(path.join(test.paths.backups, 'notes.txt'), 'à garder')
    test.desktop.saveTo = path.join(test.paths.backups, 'Misk main.miskbackup')
    await test.run('backups.create', undefined)
    for (let day = 0; day < KEPT_AUTOMATIC + 2; day++) {
      await test.app.runScheduled()
      test.clock.advance(DAY)
    }
    const names = fs.readdirSync(test.paths.backups)
    expect(names).toHaveLength(KEPT_AUTOMATIC + 2)
    expect(names).toEqual(expect.arrayContaining(['notes.txt', 'Misk main.miskbackup']))
    expect(names).not.toContain('Misk auto 2026-12-24 10h00.miskbackup')
    expect(await automatic(test)).toHaveLength(KEPT_AUTOMATIC)
  }, 30_000)

  it('are out of reach of someone without the right', async () => {
    const test = await savedShop()
    await employee(test, 'sami', ['settings.manage', 'reports.view'], SELLER)
    for (const channel of ['backups.state', 'backups.create', 'backups.pick', 'backups.pickFolder'] as const) {
      expect(await test.refused(channel, undefined, SELLER)).toMatchObject({ code: 'FORBIDDEN' })
    }
  })
})
