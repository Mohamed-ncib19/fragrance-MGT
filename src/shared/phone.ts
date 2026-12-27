/** Tunisia, where eight digits alone make a full number. */
const HOME = '216'

/**
 * Digits with the country first, as WhatsApp expects them. Null when it cannot be
 * a number: a wrong one would open someone else's conversation.
 */
export function internationalPhone(phone: string): string | null {
  const typed = phone.trim()
  const digits = typed.replace(/\D/g, '').replace(/^00/, '')
  const number = digits.length === 8 && !/^(\+|00)/.test(typed) ? HOME + digits : digits
  if (number.startsWith(HOME) && number.length !== HOME.length + 8) return null
  return /^[1-9]\d{8,14}$/.test(number) ? number : null
}

/** "21698123456" as people read it: "+216 98 123 456". */
export const readablePhone = (number: string): string =>
  number.startsWith(HOME) ? `+${number.replace(/^(\d{3})(\d{2})(\d{3})(\d{3})$/, '$1 $2 $3 $4')}` : `+${number}`
