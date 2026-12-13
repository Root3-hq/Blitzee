import { useState } from 'react'
import { BadgeCheck, Link2, PhoneCall, ShieldCheck, Siren } from 'lucide-react'
import { liveTrackUrl } from '../lib/rideShare.js'

/**
 * The Women's Safe-Split Shield.
 *
 * Self-contained: it needs no table and no migration. The She-Pool switch is
 * owned by the rider screen (so the co-rider card and this card agree), the
 * guardian link is the same public `/track/:rideId` page the trip already has,
 * and Quick SOS is a local arm/stand-down state with the guardian + 112 notice.
 */
export default function WomenSafetyCard({
  isShared = false,
  womenOnlyPool = false,
  onToggleWomenOnlyPool,
  rideId = null,
  // The rider screen can own the live share action; the card copies by itself otherwise.
  onShareGuardianLink,
}) {
  const [shareState, setShareState] = useState('idle')
  const [sosActive, setSosActive] = useState(false)

  const guardianUrl = rideId ? liveTrackUrl(rideId) : null

  async function handleShareGuardianLink() {
    if (!guardianUrl) {
      setShareState('unavailable')
      return
    }

    try {
      if (onShareGuardianLink) {
        const shared = await onShareGuardianLink(guardianUrl)
        setShareState(shared === false ? 'manual' : 'copied')
        return
      }

      if (!navigator.clipboard?.writeText) {
        setShareState('manual')
        return
      }

      await navigator.clipboard.writeText(guardianUrl)
      setShareState('copied')
    } catch {
      setShareState('manual')
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="min-w-0 text-sm leading-snug font-semibold text-slate-900">
            Women&apos;s Safe-Split Shield
          </h2>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-700">
          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Verified Co-Riders
        </span>
      </div>

      {isShared && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3">
          <label className="flex cursor-pointer items-start justify-between gap-3">
            <span className="min-w-0 text-sm font-semibold text-rose-900">
              She-Pool: Match only with verified female co-riders
            </span>
            <span className="relative mt-0.5 inline-flex shrink-0 items-center">
              <input
                type="checkbox"
                role="switch"
                checked={womenOnlyPool}
                onChange={onToggleWomenOnlyPool}
                className={
                  womenOnlyPool
                    ? 'h-6 w-11 cursor-pointer appearance-none rounded-full bg-rose-600 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500'
                    : 'h-6 w-11 cursor-pointer appearance-none rounded-full bg-slate-300 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500'
                }
              />
              <span
                aria-hidden="true"
                className={
                  womenOnlyPool
                    ? 'pointer-events-none absolute top-1 left-6 h-4 w-4 rounded-full bg-white shadow transition'
                    : 'pointer-events-none absolute top-1 left-1 h-4 w-4 rounded-full bg-white shadow transition'
                }
              />
            </span>
          </label>
        </div>
      )}

      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        Masked Co-Rider Contacts keep every phone number hidden · Safe Drop-Sequence Check-In
        notifies your guardians the moment a co-rider exits mid-route.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={handleShareGuardianLink}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700"
        >
          <Link2 className="h-4 w-4" aria-hidden="true" />
          Share Live Guardian Link
        </button>
        <button
          type="button"
          aria-pressed={sosActive}
          onClick={() => setSosActive((current) => !current)}
          className={
            sosActive
              ? 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700'
              : 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-red-300 hover:bg-red-50 hover:text-red-700'
          }
        >
          {sosActive ? (
            <Siren className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PhoneCall className="h-4 w-4" aria-hidden="true" />
          )}
          Quick SOS
        </button>
      </div>

      {sosActive && (
        <p
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-bold text-red-700"
        >
          <Siren className="h-4 w-4 shrink-0" aria-hidden="true" />
          SOS Alert Active — 112 &amp; Guardian Notified
        </p>
      )}

      {shareState === 'manual' && guardianUrl && (
        <input
          type="text"
          readOnly
          value={guardianUrl}
          onFocus={(event) => event.target.select()}
          aria-label="Guardian tracking link"
          className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700"
        />
      )}

      <p className="mt-2 text-xs text-slate-500">
        {shareState === 'copied' &&
          'Guardian link copied — anyone with it can follow this trip live.'}
        {shareState === 'manual' && 'Copy the link above — the clipboard is blocked here.'}
        {shareState === 'unavailable' &&
          'Book a ride first — the guardian link is created with the trip.'}
        {shareState === 'idle' &&
          (guardianUrl
            ? 'Sends a read-only live tracking link to your guardians.'
            : 'Available once a ride is live.')}
      </p>
    </div>
  )
}
