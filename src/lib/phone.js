/**
 * Phone number handling for the OTP login.
 *
 * Everything the app sends to Supabase must be E.164 ("+919876543210") so that
 * the number the code was sent to and the number the code is verified against
 * are byte-for-byte identical — a mismatch there is the classic reason a
 * correct OTP gets rejected.
 */

export const DEFAULT_COUNTRY_CODE = '+91'
export const NATIONAL_NUMBER_LENGTH = 10

const MIN_E164_DIGITS = 8
const MAX_E164_DIGITS = 15

function digitsOnly(value) {
  return String(value ?? '').replace(/\D/g, '')
}

/**
 * Accepts "9876543210", "98765 43210", "+91 98765 43210", "0091 98765 43210"
 * and returns E.164, or null when the input cannot be a real number.
 */
export function toE164(raw, countryCode = DEFAULT_COUNTRY_CODE) {
  const country = digitsOnly(countryCode)
  let national = digitsOnly(raw)

  if (!country || !national) return null

  if (national.startsWith('00')) national = national.slice(2)
  if (national.length > NATIONAL_NUMBER_LENGTH && national.startsWith(country)) {
    national = national.slice(country.length)
  }
  national = national.replace(/^0+/, '')

  if (national.length < MIN_E164_DIGITS) return null
  if (national.length > MAX_E164_DIGITS) return null

  return `+${country}${national}`
}

/** Groups digits the way a person reads them: "98765 43210". */
export function formatNationalInput(value) {
  const digits = digitsOnly(value).slice(0, NATIONAL_NUMBER_LENGTH)
  return digits.length > 5
    ? `${digits.slice(0, 5)} ${digits.slice(5)}`
    : digits
}

/** "+919876543210" -> "+91 98••••••10", so a screen share never leaks it. */
export function maskPhone(e164) {
  const digits = digitsOnly(e164)
  if (!digits) return ''

  const country = digitsOnly(DEFAULT_COUNTRY_CODE)
  const national = digits.startsWith(country) ? digits.slice(country.length) : digits
  if (national.length < 4) return `+${country}`

  const hidden = '•'.repeat(Math.max(2, national.length - 4))
  return `+${country} ${national.slice(0, 2)}${hidden}${national.slice(-2)}`
}
