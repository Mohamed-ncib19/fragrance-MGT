import fs from 'node:fs/promises'
import path from 'node:path'

/** Removes Electron's sample application, which a custom electronDist leaves in the package. */
export default async function afterPack({ appOutDir }) {
  await fs.rm(path.join(appOutDir, 'resources', 'default_app.asar'), { force: true })
  await fs.rm(path.join(appOutDir, 'version'), { force: true })
}
