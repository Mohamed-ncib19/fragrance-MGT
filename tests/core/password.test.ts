import { describe, expect, it } from 'vitest'
import { hashSecret, newRecoveryCode, normalizeRecoveryCode, verifySecret } from '@core/services/password'

describe('passwords', () => {
  it('hashes with the real cost and verifies', async () => {
    const hash = await hashSecret('jasmin-de-nuit')
    expect(hash).toMatch(/^scrypt\$65536\$8\$2\$/)
    expect(hash).not.toContain('jasmin')
    expect(await verifySecret('jasmin-de-nuit', hash)).toBe(true)
    expect(await verifySecret('jasmin-de-jour', hash)).toBe(false)
  })

  const cheap = { N: 16, r: 1, p: 1 }
  it('never produces the same hash twice', async () => {
    expect(await hashSecret('a', cheap)).not.toBe(await hashSecret('a', cheap))
  })
  it('accepts an accent typed in either Unicode form', async () => {
    expect(await verifySecret('e\u0301te\u0301', await hashSecret('\u00e9t\u00e9', cheap))).toBe(true)
  })
  it.each(['', 'plain', 'bcrypt$1$2$3$4$5', 'scrypt$16$1$1$'])('rejects a malformed hash "%s"', async (stored) => {
    expect(await verifySecret('x', stored)).toBe(false)
  })
})

describe('recovery code', () => {
  it('is readable on paper and tolerant when typed back', () => {
    const code = newRecoveryCode()
    expect(code).toMatch(/^([2-9A-HJKMNP-Z]{4}-){4}[2-9A-HJKMNP-Z]{4}$/)
    expect(normalizeRecoveryCode(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code.replace(/-/g, ''))
  })
})
