import { describe, expect, it } from 'vitest'
import { internationalPhone, readablePhone } from '@shared/phone'

describe('a number for WhatsApp', () => {
  it.each([
    ['98 123 456', '21698123456'], ['+216 98-123-456', '21698123456'], ['00216 98 123 456', '21698123456'], ['21698123456', '21698123456'],
    ['+33 6 12 34 56 78', '33612345678'], ['0033612345678', '33612345678']
  ])('reads %s', (typed, expected) => expect(internationalPhone(typed)).toBe(expected))

  // A wrong number would open the conversation of a stranger, with every customer in the file.
  it.each(['', '98 123', '+98 123 456', '216 98 123 45', '+216 98 123 4567', '06 12 34 56 78', 'mon numéro', '1'.repeat(16)])('refuses "%s"', (typed) =>
    expect(internationalPhone(typed)).toBeNull()
  )

  it('is written back as people read it', () => {
    expect(readablePhone('21698123456')).toBe('+216 98 123 456')
    expect(readablePhone('33612345678')).toBe('+33612345678')
    expect(internationalPhone(readablePhone('21698123456'))).toBe('21698123456')
  })
})
