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
  'audit.list'
] as const satisfies readonly Channel[]
