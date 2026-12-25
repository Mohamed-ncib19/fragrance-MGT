import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits for something the outside world does. Returns the first truthy answer. */
export async function until(what, seconds, attempt) {
  const end = Date.now() + seconds * 1000
  for (;;) {
    const answer = await attempt()
    if (answer) return answer
    if (Date.now() > end) throw new Error(`Not within ${seconds} s: ${what}`)
    await sleep(250)
  }
}

/** Starts a packaged copy on a data folder and connects to its page. */
export async function launch(exe, data) {
  const portFile = path.join(data, 'DevToolsActivePort')
  fs.rmSync(portFile, { force: true })
  const child = spawn(exe, [`--user-data-dir=${data}`, '--remote-debugging-port=0'], { stdio: 'ignore' })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  try {
    const port = await until('the application starts', 30, () => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0])
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
    const context = browser.contexts()[0]
    const page = context.pages()[0] ?? (await context.waitForEvent('page'))
    return {
      page, exited,
      async close() {
        await browser.close().catch(() => undefined)
        child.kill()
        await exited
      }
    }
  } catch (error) {
    child.kill()
    throw error
  }
}
