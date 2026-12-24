import fs from 'node:fs/promises'
import path from 'node:path'
import { protocol } from 'electron'

/**
 * The interface is served from misk://app/ rather than file://, which gives it
 * a real origin and lets us send a strict Content-Security-Policy.
 */
export const APP_ORIGIN = 'misk://app'

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  // Radix positions menus with inline styles.
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ')

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
}

/** Must run before the application is ready. */
export function registerProtocolScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'misk', privileges: { standard: true, secure: true, supportFetchAPI: true } }
  ])
}

const headers = (type: string): Record<string, string> => ({
  'Content-Type': type,
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff'
})

/** `image` finds a stored picture by number: the page never sends a path. */
export function serveRenderer(root: string, image: (id: number) => { file: string; mime: string } | null): void {
  protocol.handle('misk', async (request) => {
    const url = new URL(request.url)
    const media = /^\/media\/(\d{1,15})$/.exec(url.pathname)
    if (url.host === 'app' && media) {
      const found = image(Number(media[1]))
      const bytes = found && (await fs.readFile(found.file).catch(() => null))
      return bytes ? new Response(new Uint8Array(bytes), { headers: headers(found.mime) }) : new Response(null, { status: 404 })
    }
    const file = path.normalize(path.join(root, decodeURIComponent(url.pathname)))
    const inside = file === root || file.startsWith(root + path.sep)
    if (url.host !== 'app' || !inside) return new Response(null, { status: 404 })

    const target = url.pathname === '/' ? path.join(root, 'index.html') : file
    const type = TYPES[path.extname(target)]
    if (!type) return new Response(null, { status: 404 })
    try {
      return new Response(new Uint8Array(await fs.readFile(target)), {
        headers: headers(type)
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}
