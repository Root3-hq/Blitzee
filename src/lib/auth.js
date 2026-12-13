import { createContext, useContext } from 'react'

export const AuthContext = createContext(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth must be used inside <AuthProvider>')
  }
  return value
}

/**
 * Local-only OTP stub.
 *
 * `import.meta.env.DEV` is replaced with `false` in a production build, so this
 * whole branch collapses to '' and the stub is dead code there. It also needs
 * VITE_DEV_OTP_CODE in .env.local, which is gitignored, so a deployed site can
 * never accept a hard-coded code.
 */
export const DEV_OTP_CODE = import.meta.env.DEV
  ? String(import.meta.env.VITE_DEV_OTP_CODE ?? '').trim()
  : ''

export const isDevOtpEnabled = DEV_OTP_CODE.length === 6

const AUTH_ERROR_MESSAGES = {
  phone_provider_disabled:
    'Phone sign-in is switched off for this Supabase project. Turn it on under Authentication → Providers → Phone and connect an SMS provider such as Twilio.',
  signup_disabled: 'New sign-ups are disabled for this project.',
  otp_expired: 'That code has expired. Send yourself a new one.',
  phone_exists:
    'That number already has an account. Request a code instead of signing up.',
  over_sms_send_rate_limit:
    'Too many codes requested for this number. Wait a minute, then try again.',
  over_request_rate_limit: 'Too many attempts. Wait a minute, then try again.',
  validation_failed: 'That phone number does not look valid.',
}

/** Turns a Supabase auth error into something a rider can act on. */
export function describeAuthError(error) {
  if (!error) return 'Something went wrong. Please try again.'

  const code = String(error.code ?? error.error_code ?? '')
  if (AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code]

  const message = String(error.message ?? '')

  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return 'Could not reach Supabase. Check your connection and try again.'
  }
  if (/unsupported phone provider|phone provider/i.test(message)) {
    return AUTH_ERROR_MESSAGES.phone_provider_disabled
  }
  if (/invalid.*(token|otp)|token has expired/i.test(message)) {
    return 'That code is not right or has expired. Request a new one.'
  }
  if (/rate limit|too many/i.test(message)) {
    return 'Too many attempts. Wait a minute, then try again.'
  }
  if (/phone number.*invalid|invalid.*phone/i.test(message)) {
    return AUTH_ERROR_MESSAGES.validation_failed
  }

  return message || 'Something went wrong. Please try again.'
}
