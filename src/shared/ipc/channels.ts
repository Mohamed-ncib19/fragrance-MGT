import type { Channel } from './contract'

/**
 * Names only, so the preload script does not have to load the validation
 * library. `satisfies` rejects unknown names; a test rejects missing ones.
 */
export const CHANNELS = [
  'app.state', 'app.info', 'app.openDataFolder',
  'recovery.retry', 'recovery.openDataFolder', 'recovery.startFresh',
  'setup.saveDraft', 'setup.pickLogo', 'setup.complete',
  'auth.me', 'auth.login', 'auth.logout', 'auth.changePassword', 'auth.recoverOwner',
  'auth.renewRecoveryCode',
  'users.list', 'users.create', 'users.update', 'users.setActive', 'users.resetPassword',
  'roles.list', 'roles.create', 'roles.update', 'roles.remove',
  'settings.get', 'settings.update', 'settings.pickLogo',
  'sizes.list', 'sizes.save', 'sizes.remove',
  'products.list', 'products.save', 'products.setActive', 'products.pickImage',
  'stock.items', 'stock.saveItem', 'stock.setItemActive', 'stock.receive', 'stock.prepare', 'stock.adjust',
  'stock.withdraw', 'stock.movements',
  'suppliers.list', 'suppliers.save',
  'customers.list', 'customers.get', 'customers.save', 'customers.setActive',
  'loyalty.rules', 'loyalty.saveRule', 'loyalty.categories', 'loyalty.members',
  'sales.catalog', 'sales.quote', 'sales.create', 'sales.list', 'sales.get', 'sales.refund',
  'audit.list'
] as const satisfies readonly Channel[]
