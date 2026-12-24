import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS } from '@shared/ipc/channels'
import type { MiskApi } from '@shared/ipc/contract'

/**
 * Builds window.misk.<domain>.<action>(input) from the fixed list. The page
 * cannot name a channel itself, and ipcRenderer is never exposed.
 */
const api: Record<string, Record<string, (input?: unknown) => Promise<unknown>>> = {}
for (const channel of CHANNELS) {
  const [domain, action] = channel.split('.') as [string, string]
  api[domain] ??= {}
  api[domain][action] = (input) => ipcRenderer.invoke(channel, input)
}

contextBridge.exposeInMainWorld('misk', api as unknown as MiskApi)
