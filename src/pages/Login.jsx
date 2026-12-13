import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  MessageSquareCode,
  Phone,
  ShieldCheck,
} from 'lucide-react'
import { DEV_OTP_CODE, useAuth } from '../lib/auth.js'
import {
  DEFAULT_COUNTRY_CODE,
  formatNationalInput,
  maskPhone,
  toE164,
} from '../lib/phone.js'

const OTP_LENGTH = 6
const RESEND_COOLDOWN_SECONDS = 60

const EMPTY_DIGITS = Array.from({ length: OTP_LENGTH }, () => '')

const TRUST_POINTS = [
  {
    icon: MessageSquareCode,
    title: 'Phone number only',
    body: 'No password to invent, forget, or reuse on another site.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified by Supabase',
    body: 'The code is checked on the server. It is never stored in your browser.',
  },
  {
    icon: Phone,
    title: 'Single use, short lived',
    body: 'Each code expires after a few minutes and cannot be replayed.',
  },
]

/** Six separate boxes, with paste, autofill and arrow-key support. */
function OtpInput({
  value,
  onChange,
  onEdit,
  autoFocus = false,
  disabled = false,
  hasError = false,
  describedBy,
}) {
  const inputsRef = useRef([])

  useEffect(() => {
    if (autoFocus) {
      inputsRef.current[0]?.focus()
    }
  }, [autoFocus])

  function focusAt(index) {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, index))
    const input = inputsRef.current[clamped]
    input?.focus()
    input?.select()
  }

  function writeFrom(startIndex, text) {
    const next = [...value]
    if (!text) {
      next[startIndex] = ''
      onChange(next)
      onEdit?.()
      return
    }

    const digits = text.replace(/\D/g, '')
    const targetStart = digits.length === OTP_LENGTH ? 0 : startIndex
    let lastWritten = targetStart

    for (let i = 0; i < digits.length && targetStart + i < OTP_LENGTH; i += 1) {
      next[targetStart + i] = digits[i]
      lastWritten = targetStart + i
    }

    onChange(next)
    onEdit?.()
    focusAt(digits.length === OTP_LENGTH ? OTP_LENGTH - 1 : lastWritten + 1)
  }

  function handleChange(index, event) {
    const raw = event.target.value.replace(/\D/g, '')
    if (!raw) {
      writeFrom(index, '')
      return
    }
    writeFrom(index, raw)
  }

  function handleKeyDown(index, event) {
    if (event.key === 'Backspace') {
      if (value[index]) {
        writeFrom(index, '')
        return
      }
      event.preventDefault()
      writeFrom(index - 1, '')
      focusAt(index - 1)
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      focusAt(index - 1)
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      focusAt(index + 1)
    }
  }

  function handlePaste(event) {
    event.preventDefault()
    const pasted = event.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH)
    if (!pasted) return
    writeFrom(0, pasted)
  }

  return (
    <div
      role="group"
      aria-label="6-digit verification code"
      aria-describedby={describedBy}
      className="grid grid-cols-6 gap-2"
    >
      {Array.from({ length: OTP_LENGTH }).map((_, index) => (
        <input
          key={index}
          ref={(node) => {
            inputsRef.current[index] = node
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={1}
          value={value[index] ?? ''}
          onChange={(event) => handleChange(index, event)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          onFocus={(event) => event.target.select()}
          disabled={disabled}
          aria-label={`Code digit ${index + 1}`}
          aria-invalid={hasError}
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          className={`h-12 w-full rounded-xl border text-center font-mono text-xl font-bold text-slate-900 outline-none transition disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60 ${
            hasError
              ? 'border-red-300 bg-red-50 focus:border-red-500'
              : 'border-slate-300 focus:border-slate-900'
          }`}
        />
      ))}
    </div>
  )
}

export default function Login() {
  const { isAuthenticated, isDevOtp, requestOtp, verifyOtp } = useAuth()
  const location = useLocation()

  const [step, setStep] = useState('phone')
  const [nationalInput, setNationalInput] = useState('')
  const [otpDigits, setOtpDigits] = useState(EMPTY_DIGITS)
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState('idle')
  const [errorMsg, setErrorMsg] = useState('')
  const [cooldown, setCooldown] = useState(0)

  const otpCode = otpDigits.join('')
  const isOtpComplete = otpCode.length === OTP_LENGTH

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const requestedFrom = location.state?.from
  const redirectTo =
    typeof requestedFrom === 'string' && requestedFrom.startsWith('/')
      ? requestedFrom
      : '/rider'

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />
  }

  async function sendCode(e164) {
    setErrorMsg('')
    setBusy('sending')

    const result = await requestOtp(e164)
    setBusy('idle')

    if (!result.ok) {
      setErrorMsg(result.message)
      return
    }

    setPhone(e164)
    setOtpDigits(EMPTY_DIGITS)
    setStep('otp')
    setCooldown(RESEND_COOLDOWN_SECONDS)
  }

  function handlePhoneSubmit(event) {
    event.preventDefault()
    if (busy === 'sending') return
    const e164 = toE164(nationalInput)
    if (!e164) {
      setErrorMsg('Enter a valid mobile number (10 digits for +91).')
      return
    }
    sendCode(e164)
  }

  async function handleOtpSubmit(event) {
    event.preventDefault()
    if (!isOtpComplete) {
      setErrorMsg(`Enter all ${OTP_LENGTH} digits of the code.`)
      return
    }

    setErrorMsg('')
    setBusy('verifying')

    const result = await verifyOtp(phone, otpCode)
    setBusy('idle')

    if (!result.ok) {
      setErrorMsg(result.message)
      setOtpDigits(EMPTY_DIGITS)
    }
  }

  function handleResend() {
    if (cooldown > 0 || busy !== 'idle') return
    sendCode(phone)
  }

  function handleChangeNumber() {
    setStep('phone')
    setPhone('')
    setOtpDigits(EMPTY_DIGITS)
    setErrorMsg('')
    setCooldown(0)
  }

  const isSending = busy === 'sending'
  const isVerifying = busy === 'verifying'

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-5 py-4 sm:py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-yellow-400 text-lg font-black text-slate-900">
          B
        </span>

        {step === 'phone' ? (
          <>
            <h1 className="mt-4 text-2xl font-bold text-slate-900">
              Sign in to Blitzee
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Enter your mobile number and we'll text you a 6-digit code. No
              password needed.
            </p>

            <form onSubmit={handlePhoneSubmit} className="mt-6 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Mobile number
                </span>
                <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-300 focus-within:border-slate-900">
                  <span className="flex items-center gap-1 border-r border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-600">
                    <Phone className="h-3.5 w-3.5" />
                    {DEFAULT_COUNTRY_CODE}
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    autoFocus
                    name="phone"
                    value={nationalInput}
                    onChange={(event) =>
                      setNationalInput(formatNationalInput(event.target.value))
                    }
                    placeholder="98765 43210"
                    aria-invalid={Boolean(errorMsg)}
                    className="w-full px-3 py-3 text-base tracking-wide outline-none placeholder:text-slate-400"
                  />
                </div>
              </label>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={isSending}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending code…
                  </>
                ) : (
                  <>
                    Send OTP
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="mt-4 text-2xl font-bold text-slate-900">
              Check your messages
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              We sent a 6-digit code to{' '}
              <span className="font-semibold text-slate-900">
                {maskPhone(phone)}
              </span>
              .
            </p>

            <form onSubmit={handleOtpSubmit} className="mt-6 space-y-4">
              <OtpInput
                value={otpDigits}
                onChange={setOtpDigits}
                onEdit={() => setErrorMsg('')}
                autoFocus={step === 'otp'}
                disabled={isVerifying}
                hasError={Boolean(errorMsg)}
                describedBy={errorMsg ? 'otp-error' : undefined}
              />

              {errorMsg && (
                <p
                  id="otp-error"
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={!isOtpComplete || isVerifying}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying…
                  </>
                ) : (
                  <>
                    Verify and continue
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleChangeNumber}
                  className="flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Change number
                </button>

                <button
                  type="button"
                  onClick={handleResend}
                  disabled={cooldown > 0 || isVerifying || isSending}
                  className="font-semibold text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:text-slate-400"
                >
                  {cooldown > 0
                    ? `Resend in ${cooldown}s`
                    : isSending
                      ? 'Resending…'
                      : 'Resend code'}
                </button>
              </div>
            </form>
          </>
        )}

        {isDevOtp && (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed font-medium text-amber-900">
            <p className="font-bold">Local OTP mode — no SMS is sent</p>
            <p className="mt-0.5">
              Use <span className="font-mono font-bold">{DEV_OTP_CODE}</span>. Remove{' '}
              <span className="font-mono">VITE_DEV_OTP_CODE</span> from .env.local
              once Supabase has an SMS provider.
            </p>
          </div>
        )}
      </div>

      <ul className="grid gap-2.5 sm:grid-cols-3">
        {TRUST_POINTS.map(({ icon: Icon, title, body }) => (
          <li
            key={title}
            className="rounded-xl border border-slate-200 bg-white/60 p-3"
          >
            <Icon className="h-4 w-4 text-slate-500" />
            <p className="mt-1.5 text-[11px] font-bold text-slate-800">{title}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}