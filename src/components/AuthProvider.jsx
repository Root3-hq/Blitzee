import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AuthContext,
  DEV_OTP_CODE,
  describeAuthError,
  isDevOtpEnabled,
} from '../lib/auth.js'
import { supabase } from '../lib/supabase.js'

const LEGACY_DEV_SESSION_KEY = 'blitzee:dev-phone'

function clearLegacyDevPhone() {
  try {
    window.localStorage.removeItem(LEGACY_DEV_SESSION_KEY)
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

export default function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  // Clear any leftover mock dev phone key and restore real Supabase session.
  useEffect(() => {
    let ignore = false
    clearLegacyDevPhone()

    supabase.auth.getSession().then(({ data }) => {
      if (ignore) return
      setSession(data?.session ?? null)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession ?? null)
        setLoading(false)
      },
    )

    return () => {
      ignore = true
      listener?.subscription?.unsubscribe()
    }
  }, [])

  /** Step 1: request a 6-digit code. */
  const requestOtp = useCallback(async (phone) => {
    if (isDevOtpEnabled) return { ok: true }

    const { error } = await supabase.auth.signInWithOtp({
      phone,
      options: { shouldCreateUser: true },
    })

    return error ? { ok: false, message: describeAuthError(error) } : { ok: true }
  }, [])

  /** Step 2: verify OTP and establish a real Supabase UUID session. */
  const verifyOtp = useCallback(async (phone, token) => {
    if (isDevOtpEnabled) {
      if (token !== DEV_OTP_CODE) {
        return { ok: false, message: 'That code is not right. Try again.' }
      }

      const digits = String(phone).replace(/\D/g, '')
      const shadowEmail = `${digits}@blitzee.app`
      const shadowPassword = `Blitzee#${digits}!`

      // 1. Try signing in an existing shadow account first.
      const signInRes = await supabase.auth.signInWithPassword({
        email: shadowEmail,
        password: shadowPassword,
      })

      if (!signInRes.error && signInRes.data?.session) {
        setSession(signInRes.data.session)
        return { ok: true }
      }

      // 2. Otherwise create the shadow user so Supabase issues a real UUID.
      const signUpRes = await supabase.auth.signUp({
        email: shadowEmail,
        password: shadowPassword,
        options: {
          data: { phone },
        },
      })

      if (signUpRes.error) {
        return { ok: false, message: describeAuthError(signUpRes.error) }
      }

      if (signUpRes.data?.session) {
        setSession(signUpRes.data.session)
        return { ok: true }
      }

      return {
        ok: false,
        message:
          'Account created, but Email confirmation is enabled in Supabase. Turn off "Confirm email" under Authentication → Providers → Email.',
      }
    }

    const { data, error } = await supabase.auth.verifyOtp({
      phone,
      token,
      type: 'sms',
    })

    if (error) return { ok: false, message: describeAuthError(error) }

    setSession(data?.session ?? null)
    return { ok: true }
  }, [])

  const signOut = useCallback(async () => {
    clearLegacyDevPhone()
    await supabase.auth.signOut()
  }, [])

  const user = useMemo(() => {
    if (!session?.user) return null
    const emailPrefix = session.user.email?.split('@')[0] ?? ''
    const fallbackPhone = emailPrefix ? `+${emailPrefix}` : ''

    return {
      id: session.user.id,
      phone:
        session.user.phone ||
        session.user.user_metadata?.phone ||
        fallbackPhone,
      isDev: false,
    }
  }, [session])

  const value = useMemo(
    () => ({
      session,
      user,
      loading,
      isAuthenticated: Boolean(user),
      isDevOtp: isDevOtpEnabled,
      requestOtp,
      verifyOtp,
      signOut,
    }),
    [session, user, loading, requestOtp, verifyOtp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}