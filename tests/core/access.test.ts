import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { contract, type Channel } from '@shared/ipc/contract'
import { PERMISSION_KEYS } from '@shared/permissions'
import { WINDOW, employee, setupInput, signedInApp, unwrap } from './helpers'

const SELLER = 2
const MANAGER = 3

const forbidden = { ok: false, error: { code: 'FORBIDDEN' } }

describe('authorisation of every operation', () => {
  it('stops an employee without rights, before even looking at the input', async () => {
    const test = await signedInApp()
    // A right that no operation uses yet.
    await employee(test, 'sami', ['imports.manage'], SELLER)
    const guarded = (Object.keys(contract) as Channel[]).filter((c) => !['public', 'authenticated'].includes(contract[c].access))
    expect(guarded.length).toBeGreaterThan(10)
    for (const channel of guarded) {
      expect(await test.app.dispatch(channel as string, { nonsense: true }, SELLER), channel).toMatchObject(forbidden)
    }
  })

  it('stops anyone not signed in', async () => {
    const { app } = await signedInApp()
    for (const channel of Object.keys(contract) as Channel[]) {
      if (contract[channel].access === 'public') continue
      expect(await app.dispatch(channel as string, undefined, 50), channel).toMatchObject({ error: { code: 'UNAUTHENTICATED' } })
    }
  })

  it('refuses operations that do not exist', async () => {
    const { app } = await signedInApp()
    for (const name of ['db.query', 'constructor', '__proto__', 'toString', '']) {
      expect(await app.dispatch(name, {}, WINDOW)).toMatchObject({ error: { code: 'NOT_FOUND' } })
    }
  })

  it('applies a removed right and a deactivated account to the very next action', async () => {
    const test = await signedInApp()
    const { id, roleId } = await employee(test, 'nour', ['audit.view'], MANAGER)
    const look = () => test.app.dispatch('audit.list', {}, MANAGER)
    unwrap(await look())
    unwrap(await test.app.dispatch('roles.update', { id: roleId, name: 'Rôle nour', description: '', permissions: [] }, WINDOW))
    expect(await look()).toMatchObject(forbidden)
    unwrap(await test.app.dispatch('users.setActive', { id, isActive: false }, WINDOW))
    expect(await look()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } })
    expect(await test.app.dispatch('auth.login', { username: 'nour', password: 'definitif-2' }, MANAGER)).toMatchObject(forbidden)
  })
})

describe('individual permissions', () => {
  it('add to and remove from the role', async () => {
    const test = await signedInApp()
    const { id, roleId } = await employee(test, 'sami', ['sales.view', 'sales.create'], SELLER)
    const updated = unwrap(
      await test.app.dispatch('users.update', {
        id, fullName: 'Sami', username: 'sami', roleId,
        overrides: [{ permission: 'sales.create', effect: 'deny' }, { permission: 'stock.view', effect: 'allow' }]
      }, WINDOW)
    )
    expect(updated.permissions).toEqual(['sales.view', 'stock.view'])
    expect(unwrap(await test.app.dispatch('auth.me', undefined, SELLER))?.permissions.sort()).toEqual(['sales.view', 'stock.view'])
  })
})

describe('escalation', () => {
  const setup = async () => {
    const test = await signedInApp()
    const manager = await employee(test, 'leila', ['users.manage', 'sales.view'], MANAGER)
    const seller = await employee(test, 'sami', ['sales.view'], SELLER)
    const accountant = await employee(test, 'karim', ['finance.view'], 4)
    const roles = unwrap(await test.app.dispatch('roles.list', undefined, WINDOW))
    return { ...test, manager, seller, accountant, adminRoleId: roles[0]!.id }
  }
  const user = (id: number, roleId: number) => ({ id, fullName: 'X Y', username: `user${id}`, roleId, overrides: [] })

  it('a manager cannot grant what they do not have', async () => {
    const { app, seller, manager, adminRoleId } = await setup()
    const tries: [string, unknown][] = [
      ['users.create', { fullName: 'X', username: 'xxx', password: 'x'.repeat(8), roleId: adminRoleId, overrides: [] }],
      ['users.update', user(seller.id, adminRoleId)],
      ['users.update', { ...user(seller.id, seller.roleId), overrides: [{ permission: 'finance.view', effect: 'allow' }] }],
      ['roles.create', { name: 'Caché', description: '', permissions: ['finance.view'] }],
      ['roles.update', { id: seller.roleId, name: 'Vente', description: '', permissions: ['backups.manage'] }]
    ]
    for (const [channel, input] of tries) {
      expect(await app.dispatch(channel, input, MANAGER), channel).toMatchObject(forbidden)
    }
    expect(await app.dispatch('users.update', { ...user(manager.id, seller.roleId) }, MANAGER)).toMatchObject({ error: { code: 'INVALID_STATE' } })
    expect(await app.dispatch('roles.update', { id: manager.roleId, name: 'Moi', description: '', permissions: [] }, MANAGER))
      .toMatchObject({ error: { code: 'INVALID_STATE' } })
  })

  it('a hidden right cannot be smuggled in as role minus exception', async () => {
    const { app, seller, accountant } = await setup()
    expect(
      await app.dispatch('users.update', { ...user(seller.id, accountant.roleId), overrides: [{ permission: 'finance.view', effect: 'deny' }] }, MANAGER)
    ).toMatchObject(forbidden)
  })

  it('a manager cannot take over a stronger account', async () => {
    const { app, accountant } = await setup()
    const owner = unwrap(await app.dispatch('users.list', undefined, WINDOW)).find((u) => u.isOwner)!
    for (const id of [owner.id, accountant.id]) {
      expect(await app.dispatch('users.resetPassword', { id, password: 'pirate-123' }, MANAGER)).toMatchObject(forbidden)
      expect(await app.dispatch('users.setActive', { id, isActive: false }, MANAGER)).toMatchObject(forbidden)
    }
  })

  it('a manager can still do their job', async () => {
    const { app, seller } = await setup()
    unwrap(await app.dispatch('users.resetPassword', { id: seller.id, password: 'provisoire-9' }, MANAGER))
    unwrap(await app.dispatch('users.setActive', { id: seller.id, isActive: false }, MANAGER))
  })

  it('the owner cannot be locked out', async () => {
    const { app, seller } = await setup()
    const owner = unwrap(await app.dispatch('users.list', undefined, WINDOW)).find((u) => u.isOwner)!
    expect(await app.dispatch('users.setActive', { id: owner.id, isActive: false }, WINDOW)).toMatchObject({ error: { code: 'INVALID_STATE' } })
    expect(await app.dispatch('users.update', user(owner.id, seller.roleId), WINDOW)).toMatchObject({ error: { code: 'INVALID_STATE' } })
  })
})

describe('users and roles', () => {
  it('refuse duplicates', async () => {
    const test = await signedInApp()
    const { roleId } = await employee(test, 'sami', [], SELLER)
    expect(await test.app.dispatch('users.create', { fullName: 'Z', username: 'SAMI', roleId, password: 'x'.repeat(8), overrides: [] }, WINDOW))
      .toMatchObject({ error: { code: 'CONFLICT', fields: { username: expect.any(String) } } })
    expect(await test.app.dispatch('roles.create', { name: ' VENDEUR ', description: '', permissions: [] }, WINDOW))
      .toMatchObject({ error: { code: 'CONFLICT' } })
  })

  it('protect system roles and roles in use', async () => {
    const test = await signedInApp()
    const { roleId } = await employee(test, 'sami', [], SELLER)
    const [admin, manager] = unwrap(await test.app.dispatch('roles.list', undefined, WINDOW))
    expect(await test.app.dispatch('roles.remove', { id: roleId }, WINDOW)).toMatchObject({ error: { code: 'CONFLICT' } })
    expect(await test.app.dispatch('roles.remove', { id: manager!.id }, WINDOW)).toMatchObject({ error: { code: 'INVALID_STATE' } })
    expect(await test.app.dispatch('roles.update', { id: admin!.id, name: 'A', description: '', permissions: [] }, WINDOW))
      .toMatchObject({ error: { code: 'INVALID_STATE' } })
    expect(admin!.permissions).toEqual([...PERMISSION_KEYS])
  })
})

describe('audit log', () => {
  it('records who did what, without secrets', async () => {
    const test = await signedInApp()
    await employee(test, 'sami', ['sales.view'], SELLER)
    const { entries } = unwrap(await test.app.dispatch('audit.list', {}, WINDOW))
    expect(entries.map((e) => e.action)).toEqual(expect.arrayContaining(['setup.completed', 'auth.logged_in', 'role.created', 'user.created', 'auth.password_changed']))
    expect(entries.find((e) => e.action === 'user.created')).toMatchObject({ actorName: 'Amira Démo', entityLabel: 'Employé sami' })
    expect(JSON.stringify(entries)).not.toMatch(/scrypt|provisoire|definitif|jasmin/)
  })

  it('writes nothing when the operation fails', async () => {
    const { app } = await signedInApp()
    const count = async () => unwrap(await app.dispatch('audit.list', {}, WINDOW)).entries.length
    const before = await count()
    await app.dispatch('roles.create', { name: 'Vendeur', description: '', permissions: [] }, WINDOW)
    expect(await count()).toBe(before)
  })

  it('pages without gaps and filters by domain and day', async () => {
    const test = await signedInApp()
    for (let i = 0; i < 5; i++) unwrap(await test.app.dispatch('roles.create', { name: `R${i}`, description: '', permissions: [] }, WINDOW))
    const seen: number[] = []
    let beforeId: number | undefined
    do {
      const page = unwrap(await test.app.dispatch('audit.list', { domain: 'role', limit: 2, ...(beforeId && { beforeId }) }, WINDOW))
      seen.push(...page.entries.map((e) => e.id))
      beforeId = page.nextBeforeId ?? undefined
    } while (beforeId)
    expect(new Set(seen).size).toBe(5)
    expect(unwrap(await test.app.dispatch('audit.list', { from: '2026-12-25' }, WINDOW)).entries).toHaveLength(0)
    expect(unwrap(await test.app.dispatch('audit.list', { from: '2026-12-24', to: '2026-12-24' }, WINDOW)).entries.length).toBeGreaterThan(5)
  })
})

describe('settings', () => {
  const current = async (test: Awaited<ReturnType<typeof signedInApp>>) => {
    const { logo: _logo, ...settings } = unwrap(await test.app.dispatch('settings.get', undefined, WINDOW))
    return settings
  }

  it('records only what changed', async () => {
    const test = await signedInApp()
    unwrap(await test.app.dispatch('settings.update', { ...(await current(test)), phone: '71 111 111' }, WINDOW))
    const [entry] = unwrap(await test.app.dispatch('audit.list', { domain: 'settings' }, WINDOW)).entries
    expect(entry).toMatchObject({ before: { phone: setupInput().boutique.phone }, after: { phone: '71 111 111' } })
    unwrap(await test.app.dispatch('settings.update', await current(test), WINDOW))
    expect(unwrap(await test.app.dispatch('audit.list', { domain: 'settings' }, WINDOW)).entries).toHaveLength(1)
  })

  it('accepts a real image as logo and refuses a disguised file', async () => {
    const test = await signedInApp()
    const pick = () => test.app.dispatch('settings.pickLogo', undefined, WINDOW)
    expect(unwrap(await pick())).toBeNull()

    test.desktop.image = path.join(test.paths.root, 'faux.png')
    fs.writeFileSync(test.desktop.image, '<script>alert(1)</script>')
    expect(await pick()).toMatchObject({ error: { code: 'VALIDATION' } })

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
    fs.writeFileSync(test.desktop.image, png)
    const logo = unwrap(await pick())!
    expect(unwrap(await pick())!.id).toBe(logo.id)
    const saved = unwrap(await test.app.dispatch('settings.update', { ...(await current(test)), logoId: logo.id }, WINDOW))
    expect(saved.logo).toBe(`data:image/png;base64,${png.toString('base64')}`)
  })
})
