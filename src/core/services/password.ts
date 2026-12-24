import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'

export interface ScryptCost {
  N: number
  r: number
  p: number
}

/** OWASP recommendation for scrypt: about 64 MB and a fraction of a second. */
export const DEFAULT_COST: ScryptCost = { N: 2 ** 16, r: 8, p: 2 }

const derive = (secret: string, salt: Buffer, { N, r, p }: ScryptCost): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(secret.normalize('NFC'), salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  })

/** The cost is stored with the hash, so it can be raised without a reset. */
export async function hashSecret(secret: string, cost: ScryptCost = DEFAULT_COST): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(secret, salt, cost)
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$')
}

export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split('$')
  if (scheme !== 'scrypt' || !N || !r || !p || !salt || !key) return false
  const expected = Buffer.from(key, 'base64')
  const actual = await derive(secret, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p })
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

// No 0/O, 1/I/L: the code is copied from paper.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

/** 20 characters, about 99 bits: "K7QM-2XPA-…" */
export function newRecoveryCode(): string {
  const chars = Array.from({ length: 20 }, () => ALPHABET[randomInt(ALPHABET.length)])
  return chars.join('').replace(/(.{4})(?!$)/g, '$1-')
}

export const normalizeRecoveryCode = (code: string): string =>
  code.toUpperCase().replace(/[^0-9A-Z]/g, '')
