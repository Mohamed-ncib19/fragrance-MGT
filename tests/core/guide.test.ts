import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const SOURCE = path.resolve('src/renderer/src')

it('points only at things that exist on the screens', () => {
  const files = fs.readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.tsx'))
  const screens = files.map((name) => fs.readFileSync(path.join(SOURCE, name), 'utf8')).join('\n')
  const placed = new Set([...screens.matchAll(/(?:data-guide|\bguide)="([a-z-]+)"/g)].map(([, name]) => name))
  const steps = fs.readFileSync(path.join(SOURCE, 'lib/guide.ts'), 'utf8')
  const pointed = [...steps.matchAll(/target: \[([^\]]+)\]/g)].flatMap(([, list]) => [...list!.matchAll(/'([a-z-]+)'/g)].map(([, name]) => name))
  expect(pointed.length).toBeGreaterThan(20)
  expect(pointed.filter((name) => !placed.has(name))).toEqual([])
})
