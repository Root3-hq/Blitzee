import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AuthContext,
  DEV_OTP_CODE,
  describeAuthError,
  isDevOtpEnabled,
} from '../lib/auth.js'
import { supabase } from '../lib/supabase.js'

const DEV_SESSION_KEY = 'blitzee:dev-phone'

function readDevPhone() {
  if (!isDevOtpEnabled) return null
  try {
    return window.localStorage.getItem(DEV_SESSION_KEY)
  } catch {
    return null
  }
}

function storeDevPhone(phone) {
  try {
    if (phone) window.localStorage.setItem(DEV_SESSION_KEY, phone)
    else window.localStorage.removeItem(DEV_SESSION_KEY)
  } catch {
    // Private browsing with storage disabled: the stub simply will not persist.
  }
}

export default function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [devPhone, setDevPhone] = useState(readDevPhone)
  const [loading, setLoading] = useState(true)

  // Restore the persisted session, then follow sign-in / sign-out / refresh.
  useEffect(() => {
    let ignore = false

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

  /** Step 1: text a 6-digit code to the number. */
  const requestOtp = useCallback(async (phone) => {
    if (isDevOtpEnabled) return { ok: true }

    const { error } = await supabase.auth.signInWithOtp({
      phone,
      options: { shouldCreateUser: true },
    })

    return error ? { ok: false, message: describeAuthError(error) } : { ok: true }
  }, [])

  /** Step 2: exchange the code for a session. The code is checked server-side. */
  const verifyOtp = useCallback(async (phone, token) => {
    if (isDevOtpEnabled) {
      if (token !== DEV_OTP_CODE) {
        return { ok: false, message: 'That code is not right. Try again.' }
      }
      storeDevPhone(phone)
      setDevPhone(phone)
      return { ok: true }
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
    storeDevPhone(null)
    setDevPhone(null)
    await supabase.auth.signOut()
  }, [])

  const user = useMemo(() => {
    if (session?.user) {
      return {
        id: session.user.id,
        phone: session.user.phone ?? '',
        isDev: false,
      }
    }
    if (devPhone) {
      return { id: `dev:${devPhone}`, phone: devPhone, isDev: true }
    }
    return null
  }, [session, devPhone])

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
