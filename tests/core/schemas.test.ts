import { expect, it } from 'vitest'
import { z } from 'zod'
import * as schemas from '@shared/schemas'

it('never answers in English, whatever is wrong', () => {
  const messages = new Set<string>()
  const wrong = [undefined, null, NaN, '', 'x', -1, 1.5, 1e15, [], {}, true, 'z'.repeat(3000)]
  const objects = Object.values(schemas).filter((schema): schema is typeof schemas.expenseSchema => schema instanceof z.ZodObject)
  expect(objects.length).toBeGreaterThan(20)
  for (const schema of objects) {
    for (const value of wrong) {
      const input = Object.fromEntries(Object.keys(schema.shape).map((key) => [key, value]))
      schema.safeParse(input).error?.issues.forEach((issue) => messages.add(issue.message))
    }
  }
  expect(messages).toContain('À compléter')
  expect([...messages].filter((message) => /invalid |expected|received|too |must|required/i.test(message))).toEqual([])
})
