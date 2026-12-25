import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve('src/shared'), '@core': resolve('src/core') } },
  // Real files and databases: the limit only stops a test that hangs, even on a slow disk.
  test: { include: ['tests/core/**/*.test.ts'], environment: 'node', testTimeout: 60_000 }
})
