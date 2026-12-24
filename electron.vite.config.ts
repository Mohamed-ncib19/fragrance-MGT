import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const shared = resolve('src/shared')
const core = resolve('src/core')

// Only `dependencies` (better-sqlite3, a native module) stay external.
// Everything else is bundled, so the installer ships no node_modules tree.
export default defineConfig({
  main: {
    resolve: { alias: { '@shared': shared, '@core': core } }
  },
  preload: {
    resolve: { alias: { '@shared': shared } },
    build: {
      externalizeDeps: false,
      rollupOptions: {
        // A sandboxed preload must be a single CommonJS file.
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    resolve: { alias: { '@shared': shared, '@': resolve('src/renderer/src') } },
    plugins: [react(), tailwindcss()],
    // The security policy refuses data: fonts, so nothing may be inlined.
    build: { assetsInlineLimit: 0 }
  }
})
