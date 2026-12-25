import path from 'node:path'

export interface AppPaths {
  root: string
  dataDir: string
  database: string
  marker: string
  attachments: string
  backups: string
  /** Where a backup is put together. Emptied at each use. */
  packing: string
  /** Where a chosen backup is unpacked and checked before it replaces anything. */
  staging: string
  logs: string
  migrations: string
}

export function appPaths(root: string, migrations: string): AppPaths {
  const dataDir = path.join(root, 'data')
  return {
    root,
    dataDir,
    database: path.join(dataDir, 'misk.sqlite'),
    marker: path.join(dataDir, 'install.json'),
    attachments: path.join(root, 'attachments'),
    backups: path.join(root, 'backups'),
    // Under the same root as the database, so that a rename is enough to swap them.
    packing: path.join(root, 'temp', 'sauvegarde'),
    staging: path.join(root, 'temp', 'restauration'),
    logs: path.join(root, 'logs'),
    migrations
  }
}
