import path from 'node:path'

export interface AppPaths {
  root: string
  dataDir: string
  database: string
  marker: string
  attachments: string
  backups: string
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
    logs: path.join(root, 'logs'),
    migrations
  }
}
