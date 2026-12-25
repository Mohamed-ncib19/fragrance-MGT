import { describe, expect, it } from 'vitest'
import { lockDuration } from '@core/services/auth'
import { OWNER, WINDOW, configuredApp, employee, openApp, signedInApp, unwrap } from './helpers'

const attempt = (test: Awaited<ReturnType<typeof configuredApp>>, password: string) =>
  test.app.dispatch('auth.login', { username: OWNER.username, password }, WINDOW)

describe('the guide', () => {
  it('is offered once to each person, whatever the computer', async () => {
    const test = await signedInApp()
    await employee(test, 'sami', ['sales.create'], 2)
    const seen = async (windowId: number) => unwrap(await test.app.dispatch('auth.me', undefined, windowId))?.guideSeen
    expect(await seen(WINDOW)).toBe(false)
    expect(unwrap(await test.app.dispatch('auth.guideSeen', undefined, WINDOW))).toMatchObject({ username: OWNER.username, guideSeen: true })
    expect(await seen(WINDOW)).toBe(true)
    expect(await seen(2)).toBe(false)

    // Kept with the account, so it follows the data.
    test.app.close()
    const { app } = openApp(test.paths)
    expect(unwrap(await app.dispatch('auth.login', OWNER, WINDOW)).guideSeen).toBe(true)
    unwrap(await app.dispatch('auth.logout', undefined, WINDOW))
    expect(await app.dispatch('auth.guideSeen', undefined, WINDOW)).toMatchObject({ error: { code: 'UNAUTHENTICATED' } })
  })
})

describe('login', () => {
  it('signs in whatever the case of the username, and signs out', async () => {
    const { app } = await configuredApp()
    const user = unwrap(await app.dispatch('auth.login', { username: ' AMIRA ', password: OWNER.password }, WINDOW))
    expect(user).toMatchObject({ fullName: 'Amira Démo', isOwner: true })
    expect(JSON.stringify(user)).not.toMatch(/scrypt|hash/i)
    unwrap(await app.dispatch('auth.logout', undefined, WINDOW))
    expect(unwrap(await app.dispatch('auth.me', undefined, WINDOW))).toBeNull()
    expect(await app.dispatch('users.list', undefined, WINDOW)).toMatchObject({ error: { code: 'UNAUTHENTICATED' } })
  })

  it('gives the same answer for a wrong name and a wrong password', async () => {
    const test = await configuredApp()
    const wrongName = await test.app.dispatch('auth.login', { username: 'personne', password: 'x' }, WINDOW)
    expect(wrongName).toEqual(await attempt(test, 'mauvais'))
  })

  it('does not share a session between windows, nor keep it after a restart', async () => {
    const { app, paths } = await signedInApp()
    expect(unwrap(await app.dispatch('auth.me', undefined, 99))).toBeNull()
    app.close()
    expect(unwrap(await openApp(paths).app.dispatch('auth.me', undefined, WINDOW))).toBeNull()
  })

  it('a failed login ends the previous session', async () => {
    const test = await signedInApp()
    await attempt(test, 'mauvais')
    expect(unwrap(await test.app.dispatch('auth.me', undefined, WINDOW))).toBeNull()
  })
})

describe('lockout', () => {
  it('grows up to 15 minutes', () => {
    expect([1, 4, 5, 6, 7, 20].map(lockDuration)).toEqual([0, 0, 30_000, 60_000, 120_000, 900_000])
  })

  it('blocks even the right password, survives a restart, then expires', async () => {
    const test = await configuredApp()
    for (let i = 0; i < 5; i++) expect(await attempt(test, 'mauvais')).toMatchObject({ error: { code: 'UNAUTHENTICATED' } })
    expect(await attempt(test, OWNER.password)).toMatchObject({ error: { code: 'LOCKED' } })

    test.app.close()
    const restarted = openApp(test.paths, test.clock.now)
    const login = () => restarted.app.dispatch('auth.login', OWNER, WINDOW)
    expect(await login()).toMatchObject({ error: { code: 'LOCKED' } })
    restarted.clock.advance(31_000)
    unwrap(await login())
  })

  it('counts attempts sent at the same moment', async () => {
    const test = await configuredApp()
    const burst = [...Array.from({ length: 20 }, (_, i) => `essai-${i}`), OWNER.password]
    const codes = (await Promise.all(burst.map((password) => attempt(test, password)))).map((r) => (r.ok ? 'OK' : r.error.code))
    expect(codes.filter((code) => code === 'UNAUTHENTICATED')).toHaveLength(5)
    expect(codes.filter((code) => code === 'LOCKED')).toHaveLength(16)
  })

  it('also covers the password asked when changing it', async () => {
    const { app } = await signedInApp()
    const guess = () =>
      app.dispatch('auth.changePassword', { currentPassword: 'mauvais', newPassword: 'nouveau-mdp' }, WINDOW)
    for (let i = 0; i < 5; i++) expect(await guess()).toMatchObject({ error: { code: 'VALIDATION' } })
    expect(await guess()).toMatchObject({ error: { code: 'LOCKED' } })
  })
})

describe('password change', () => {
  it('replaces the password', async () => {
    const test = await signedInApp()
    unwrap(await test.app.dispatch('auth.changePassword', { currentPassword: OWNER.password, newPassword: 'ambre-et-oud' }, WINDOW))
    expect(await attempt(test, OWNER.password)).toMatchObject({ ok: false })
    unwrap(await attempt(test, 'ambre-et-oud'))
  })

  it('is required first after an administrator set the password', async () => {
    const { app } = await signedInApp()
    const [, , seller] = unwrap(await app.dispatch('roles.list', undefined, WINDOW))
    unwrap(await app.dispatch('users.create', { fullName: 'Sami', username: 'sami', roleId: seller!.id, password: 'provisoire-1', overrides: [] }, WINDOW))
    const user = unwrap(await app.dispatch('auth.login', { username: 'sami', password: 'provisoire-1' }, 2))
    expect(user.mustChangePassword).toBe(true)
    expect(await app.dispatch('settings.get', undefined, 2)).toMatchObject({ error: { code: 'PASSWORD_CHANGE_REQUIRED' } })
    unwrap(await app.dispatch('auth.changePassword', { currentPassword: 'provisoire-1', newPassword: 'definitif-2' }, 2))
    unwrap(await app.dispatch('settings.get', undefined, 2))
  })
})

describe('owner recovery', () => {
  const recover = (test: Awaited<ReturnType<typeof configuredApp>>, recoveryCode: string) =>
    test.app.dispatch('auth.recoverOwner', { username: OWNER.username, recoveryCode, newPassword: 'nouveau-mdp' }, WINDOW)

  it('works once per code and gives a new one', async () => {
    const test = await configuredApp()
    const { recoveryCode } = unwrap(await recover(test, test.recoveryCode.toLowerCase()))
    expect(recoveryCode).not.toBe(test.recoveryCode)
    unwrap(await attempt(test, 'nouveau-mdp'))
    expect(await recover(test, test.recoveryCode)).toMatchObject({ ok: false })
    unwrap(await recover(test, recoveryCode))
  })

  it('cannot be guessed freely, nor used by an employee', async () => {
    const test = await signedInApp()
    await employee(test, 'sami', ['sales.view'], 2)
    expect(
      await test.app.dispatch('auth.recoverOwner', { username: 'sami', recoveryCode: test.recoveryCode, newPassword: 'x'.repeat(8) }, WINDOW)
    ).toMatchObject({ error: { code: 'UNAUTHENTICATED' } })
    expect(await test.app.dispatch('auth.renewRecoveryCode', { password: 'definitif-2' }, 2)).toMatchObject({ error: { code: 'FORBIDDEN' } })
    for (let i = 0; i < 5; i++) await recover(test, 'AAAA-AAAA-AAAA-AAAA-AAAA')
    expect(await recover(test, test.recoveryCode)).toMatchObject({ error: { code: 'LOCKED' } })
  })
})
