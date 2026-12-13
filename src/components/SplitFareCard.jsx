import { useState } from 'react'
import { Check, Smartphone, Users, Wallet } from 'lucide-react'
import { formatRupees } from '../lib/fare.js'

const RIDER_COUNTS = [2, 3, 4]
const GUEST_NAMES = ['Priya', 'Rahul', 'Sneha']
const UPI_HANDLES = ['okhdfcbank', 'okaxis', 'okicici']

/**
 * Per-person split of the locked fare plus a simulated UPI collect list.
 * `open`/`onToggle` are owned by the page so a shared ride opens by default
 * without an effect syncing state after the ride loads.
 */
export default function SplitFareCard({
  totalFare = 0,
  riders = 3,
  onRidersChange,
  open = false,
  onToggle,
  isSharedRide = false,
}) {
  const [requestsSent, setRequestsSent] = useState(false)

  const count = RIDER_COUNTS.includes(Number(riders)) ? Number(riders) : 3
  const total = Math.max(0, Math.round(Number(totalFare) || 0))
  // Round each share up so the collected amount always covers the fare.
  const perPerson = Math.ceil(total / count)
  const buffer = perPerson * count - total

  const guests = Array.from({ length: count - 1 }, (_, index) => ({
    name: GUEST_NAMES[index % GUEST_NAMES.length],
    vpa: `${GUEST_NAMES[index % GUEST_NAMES.length].toLowerCase()}@${
      UPI_HANDLES[index % UPI_HANDLES.length]
    }`,
  }))

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Split fare
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {isSharedRide ? 'This is a shared ride' : 'Share this fare with co-riders'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatRupees(total)} trip total · {count} riders
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={open}
          aria-label="Split fare"
          onClick={() => onToggle?.(!open)}
          className={
            open
              ? 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-emerald-600 transition'
              : 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300 transition'
          }
        >
          <span
            className={
              open
                ? 'inline-block h-4 w-4 translate-x-6 rounded-full bg-white shadow transition'
                : 'inline-block h-4 w-4 translate-x-1 rounded-full bg-white shadow transition'
            }
          />
        </button>
      </div>

      {open && (
        <>
          <div role="radiogroup" aria-label="Riders sharing this fare" className="mt-4 grid grid-cols-3 gap-2">
            {RIDER_COUNTS.map((option) => {
              const selected = option === count
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onRidersChange?.(option)}
                  className={
                    selected
                      ? 'rounded-xl border border-slate-900 bg-slate-900 px-2 py-2 text-center text-white shadow-sm transition'
                      : 'rounded-xl border border-slate-200 bg-white px-2 py-2 text-center text-slate-700 transition hover:border-slate-400 hover:bg-slate-50'
                  }
                >
                  <span className="block text-sm font-bold">{option}</span>
                  <span
                    className={
                      selected ? 'block text-[10px] text-white/70' : 'block text-[10px] text-slate-500'
                    }
                  >
                    riders
                  </span>
                </button>
              )
            })}
          </div>

          <div className="mt-4 rounded-xl bg-slate-900 p-4 text-white">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-300 uppercase">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              Each rider pays
            </div>
            <p className="mt-1 text-3xl font-black tracking-tight">{formatRupees(perPerson)}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] text-slate-300">
              <span>
                {formatRupees(total)} ÷ {count} riders
              </span>
              <span>
                {buffer > 0 ? `₹${buffer} rounding buffer` : 'Exact split, no rounding'}
              </span>
            </div>
          </div>

          <ul className="mt-4 space-y-2">
            <li className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                You
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-emerald-900">Your share</p>
                <p className="truncate font-mono text-[11px] text-emerald-700">paid in the app</p>
              </div>
              <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-800">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {formatRupees(perPerson)}
              </span>
            </li>

            {guests.map((guest) => (
              <li
                key={guest.name}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-slate-500">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-900">{guest.name}</p>
                  <p className="truncate font-mono text-[11px] text-slate-500">{guest.vpa}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-bold text-slate-900">{formatRupees(perPerson)}</p>
                  <p
                    className={
                      requestsSent
                        ? 'text-[10px] font-semibold text-emerald-700'
                        : 'text-[10px] font-semibold text-amber-700'
                    }
                  >
                    {requestsSent ? 'Request sent' : 'UPI pending'}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => setRequestsSent((current) => !current)}
            className={
              requestsSent
                ? 'mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100'
                : 'mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 transition hover:bg-slate-50'
            }
          >
            {requestsSent ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                UPI requests sent
              </>
            ) : (
              <>
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                Send UPI split requests
              </>
            )}
          </button>

          <p className="mt-2 text-center text-[10px] text-slate-400">
            Simulated UPI collect — no money moves in this demo.
          </p>
        </>
      )}
    </div>
  )
}
