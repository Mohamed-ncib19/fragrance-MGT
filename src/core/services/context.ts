import type { Db } from '../db/connection'
import type { AppPaths } from '../app/paths'
import type { ScryptCost } from './password'

/** What every service needs. Tests pass their own clock and a cheap hash. */
export interface ServiceContext {
  db: Db
  paths: AppPaths
  now: () => Date
  passwordCost?: ScryptCost
}
