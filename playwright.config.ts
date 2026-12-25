import { defineConfig } from '@playwright/test'

const isRemote = !!process.env.CI

export default defineConfig({
  testDir: 'tests/e2e',
  // GitHub's computers are several times slower than a desk computer.
  timeout: isRemote ? 240_000 : 60_000,
  expect: { timeout: isRemote ? 20_000 : 5000 },
  // Every test starts its own Electron with its own temporary data folder.
  workers: isRemote ? 2 : 3,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' }
})
