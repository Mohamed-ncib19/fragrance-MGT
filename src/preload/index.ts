import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { CHANNELS, FILE_CHANNELS } from '@shared/ipc/channels'
import type { MiskApi } from '@shared/ipc/contract'

/**
 * Builds window.misk.<domain>.<action>(input) from the fixed list. The page
 * cannot name a channel itself, and ipcRenderer is never exposed.
 *
 * A dropped file is the one thing named by a path. The page gives the file it
 * received from the person, never the path: made up by a script, it has none.
 */
const api: Record<string, Record<string, (input?: unknown) => Promise<unknown>>> = {}
for (const channel of CHANNELS) {
  const [domain, action] = channel.split('.') as [string, string]
  api[domain] ??= {}
  api[domain][action] = (FILE_CHANNELS as readonly string[]).includes(channel)
    ? (file) => ipcRenderer.invoke(channel, { path: webUtils.getPathForFile(file as File) })
    : (input) => ipcRenderer.invoke(channel, input)
}

contextBridge.exposeInMainWorld('misk', api as unknown as MiskApi)
