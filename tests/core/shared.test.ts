import { describe, expect, it } from 'vitest'
import { businessDate, formatDate, localDayRange } from '@shared/dates'
import { CHANNELS } from '@shared/ipc/channels'
import { contract } from '@shared/ipc/contract'
import { formatMoney, parseMoney } from '@shared/money'
import { DEFAULT_ROLES, PERMISSION_KEYS } from '@shared/permissions'
import { nameKey } from '@shared/text'

const plain = (text: string): string => text.replace(/\u00a0/g, ' ')

describe('money', () => {
  it.each([
    [0, '0,000 DT'],
    [45_000, '45,000 DT'],
    [1_234_500, '1 234,500 DT'],
    [-7_250, '−7,250 DT'],
    [5, '0,005 DT'],
    [1_000_000_000, '1 000 000,000 DT']
  ])('formats %i millimes', (value, expected) => expect(plain(formatMoney(value))).toBe(expected))

  it('follows the decimals of the currency', () => {
    expect(plain(formatMoney(12_340, 'EUR'))).toBe('12,34 €')
    expect(parseMoney('12,345', 'EUR')).toBeNull()
  })

  it.each([
    ['45', 45_000], ['45,5', 45_500], ['45.005', 45_005], ['1 250,75', 1_250_750], ['0,1', 100], ['0,3', 300]
  ])('reads %s exactly', (text, expected) => expect(parseMoney(text)).toBe(expected))

  it.each(['', '-5', '1,2,3', 'abc', '1,2345', '1e3', '99999999999999999'])('refuses "%s"', (text) =>
    expect(parseMoney(text)).toBeNull()
  )

  it('refuses to format a fraction of a millime', () => expect(() => formatMoney(1.5)).toThrow())
})

describe('dates', () => {
  it('uses the local day just after midnight', () => {
    expect(businessDate(new Date(2026, 0, 1, 0, 30))).toBe('2026-01-01')
    expect(businessDate(new Date(2025, 11, 31, 23, 59))).toBe('2025-12-31')
  })
  it('covers exactly one local day', () => {
    const [start, end] = localDayRange('2026-02-28')
    expect(new Date(start)).toEqual(new Date(2026, 1, 28))
    expect(new Date(end)).toEqual(new Date(2026, 2, 1))
  })
  it('formats in French', () => expect(formatDate(new Date(2026, 7, 5), 'dd MMM yyyy')).toBe('05 août 2026'))
})

describe('text', () => {
  it('ignores case, accents and extra spaces', () => expect(nameKey('  Vendeur   Été ')).toBe('vendeur ete'))
})

describe('operation list', () => {
  it('exposes every operation of the contract, once', () => {
    expect([...CHANNELS].sort()).toEqual(Object.keys(contract).sort())
  })

  it('declares who may use each operation', () => {
    for (const [name, operation] of Object.entries(contract)) {
      expect(['public', 'authenticated', ...PERMISSION_KEYS], name).toContain(operation.access)
    }
  })

  it('keeps the list of public operations short and known', () => {
    const open = Object.entries(contract).filter(([, o]) => o.access === 'public').map(([name]) => name)
    expect(open.sort()).toEqual([
      'app.state', 'auth.login', 'auth.logout', 'auth.me', 'auth.recoverOwner',
      'recovery.checkUpdate', 'recovery.installUpdate', 'recovery.openDataFolder', 'recovery.pickBackup', 'recovery.restore', 'recovery.retry',
      'recovery.startFresh', 'recovery.updateState',
      'setup.complete', 'setup.pickBackup', 'setup.pickLogo', 'setup.restore', 'setup.saveDraft'
    ])
  })
})

describe('default roles', () => {
  it('keeps finances and stock corrections away from sellers', () => {
    const seller = DEFAULT_ROLES.find((r) => r.name === 'Vendeur')!
    expect(seller.permissions).not.toEqual(expect.arrayContaining(['finance.view']))
    for (const key of ['finance.view', 'finance.manage', 'reports.view', 'stock.adjust', 'users.manage', 'updates.manage'] as const) {
      expect(seller.permissions).not.toContain(key)
    }
  })
})
