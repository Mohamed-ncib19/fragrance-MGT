import type { Channel } from './contract'

/**
 * Names only, so the preload script does not have to load the validation
 * library. `satisfies` rejects unknown names; a test rejects missing ones.
 */
export const CHANNELS = [
  'app.state', 'app.info', 'app.openDataFolder',
  'recovery.retry', 'recovery.openDataFolder', 'recovery.startFresh', 'recovery.pickBackup', 'recovery.restore',
  'recovery.updateState', 'recovery.checkUpdate', 'recovery.installUpdate',
  'setup.saveDraft', 'setup.pickLogo', 'setup.pickBackup', 'setup.restore', 'setup.complete',
  'auth.me', 'auth.login', 'auth.logout', 'auth.changePassword', 'auth.recoverOwner',
  'auth.renewRecoveryCode', 'auth.guideSeen',
  'users.list', 'users.create', 'users.update', 'users.setActive', 'users.resetPassword',
  'roles.list', 'roles.create', 'roles.update', 'roles.remove',
  'settings.get', 'settings.update', 'settings.pickLogo', 'settings.setFeature',
  'sizes.list', 'sizes.save', 'sizes.remove',
  'products.list', 'products.save', 'products.setActive', 'products.remove', 'products.pickImage',
  'stock.items', 'stock.saveItem', 'stock.setItemActive', 'stock.removeItem', 'stock.receive', 'stock.prepare', 'stock.adjust',
  'stock.withdraw', 'stock.movements',
  'suppliers.list', 'suppliers.save', 'suppliers.remove',
  'customers.list', 'customers.get', 'customers.save', 'customers.setActive', 'customers.remove',
  'loyalty.rules', 'loyalty.saveRule', 'loyalty.choices', 'loyalty.members',
  'sales.catalog', 'sales.quote', 'sales.create', 'sales.list', 'sales.get', 'sales.refund',
  'cash.state', 'cash.open', 'cash.close', 'cash.move', 'cash.sessions',
  'finance.summary', 'finance.journal',
  'expenses.list', 'expenses.create', 'expenses.cancel',
  'dashboard.get',
  'reports.get', 'reports.export', 'reports.openLast',
  'backups.state', 'backups.create', 'backups.configure', 'backups.pickFolder', 'backups.forgetFolder', 'backups.openFolder',
  'backups.whatsapp', 'backups.pick', 'backups.drop', 'backups.preview', 'backups.restore',
  'updates.state', 'updates.check', 'updates.install',
  'audit.list'
] as const satisfies readonly Channel[]

/** The page hands over a file; the preload script alone turns it into a path. */
export const FILE_CHANNELS = ['backups.drop'] as const satisfies readonly Channel[]
export type FileChannel = (typeof FILE_CHANNELS)[number]
