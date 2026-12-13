import { useMemo, useState } from 'react'
import { Check, Leaf, ShieldCheck, Users, X } from 'lucide-react'
import { CO2_FORMULA_NOTE, co2SavedKg } from '../lib/co2.js'
import { VEHICLE_TYPES, formatRupees } from '../lib/fare.js'
import {
  DROP_MATCH_RADIUS_KM,
  PICKUP_MATCH_RADIUS_KM,
  findCoRiderMatches,
  isVerifiedFemale,
  splitSharedFare,
} from '../lib/rideMatch.js'

const MODE_META = {
  'en-route': {
    label: 'En-route join',
    chip: 'bg-indigo-100 text-indigo-800',
    blurb: 'Vacant seat in a car already on this corridor — no second vehicle.',
  },
  corridor: {
    label: 'Corridor match',
    chip: 'bg-sky-100 text-sky-800',
    blurb: 'Picked up on the way; their drop-off sits on this corridor.',
  },
}

/**
 * The 1.0 km corridor matcher and the distance-proportional fare split.
 * Matches are scored live from the pickup/drop pins, so moving either pin
 * re-runs the Haversine check instead of showing a canned list.
 */
export default function SharedRideCard({
  pickup = null,
  drop = null,
  distanceKm = 0,
  vehicleType = 'auto',
  isShared = false,
  womenOnlyPool = false,
  onToggleShared = null,
  tipAmount = 0,
}) {
  const [excludedIds, setExcludedIds] = useState([])

  const matches = useMemo(
    () => findCoRiderMatches(pickup, drop, { womenOnlyPool }),
    [pickup, drop, womenOnlyPool],
  )
  const matched = matches.filter((match) => match.ok)
  const active = matched.filter((match) => !excludedIds.includes(match.id))
  const seats = VEHICLE_TYPES.find((vehicle) => vehicle.id === vehicleType)?.seats ?? 3
  const overCapacity = active.length + 1 > seats

  const split = splitSharedFare({
    vehicleType,
    riders: [
      { id: 'me', name: 'You', km: distanceKm, tip: tipAmount, isMe: true },
      ...active.map((match) => ({
        id: match.id,
        name: match.name,
        km: match.riderKm,
      })),
    ],
  })
  const mine = split.rows.find((row) => row.isMe)
  const riders = split.rows.length
  const co2Each = co2SavedKg({ km: distanceKm, vehicleType, riders })
  const co2Total = co2SavedKg({ km: distanceKm, vehicleType, riders }) * riders

  function toggleMatch(id) {
    setExcludedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            1.0 km ride-share corridor
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {matched.length > 0
              ? `${matched.length} co-rider${matched.length > 1 ? 's' : ''} on your corridor`
              : 'Looking for co-riders on your corridor'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Matched by pickup and drop proximity, then split per km.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={isShared}
          aria-label="Share this corridor"
          onClick={() => onToggleShared?.(!isShared)}
          className={
            isShared
              ? 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-emerald-600 transition'
              : 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300 transition'
          }
        >
          <span
            className={
              isShared
                ? 'inline-block h-4 w-4 translate-x-6 rounded-full bg-white shadow transition'
                : 'inline-block h-4 w-4 translate-x-1 rounded-full bg-white shadow transition'
            }
          />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
          Pickup ≤ {PICKUP_MATCH_RADIUS_KM.toFixed(1)} km
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
          Drop ≤ {DROP_MATCH_RADIUS_KM.toFixed(1)} km / on corridor
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
          {seats} seats
        </span>
      </div>

      {womenOnlyPool && (
        <p className="mt-3 inline-flex items-start gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
          <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          She-Pool Active: Showing verified female co-riders only
        </p>
      )}

      {!pickup || !drop ? (
        <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs text-slate-500">
          Pick a pickup and a drop-off to score nearby riders against your corridor.
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-2">
            {matches.map((match) => {
              const included = match.ok && !excludedIds.includes(match.id)
              const meta = MODE_META[match.mode]

              return (
                <li
                  key={match.id}
                  className={
                    match.ok
                      ? 'rounded-xl border border-slate-200 bg-slate-50 p-3'
                      : 'rounded-xl border border-dashed border-slate-200 bg-white p-3'
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-xs font-bold text-slate-900">
                        {match.name}
                        {isVerifiedFemale(match) && (
                          <span className="shrink-0 rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-rose-700 uppercase">
                            Verified Female
                          </span>
                        )}
                        {meta && (
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black tracking-wide uppercase ${meta.chip}`}
                          >
                            {meta.label}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                        pickup {match.pickupKm.toFixed(2)} km · drop{' '}
                        {match.dropKm.toFixed(2)} km · corridor{' '}
                        {match.corridorKm.toFixed(2)} km
                      </p>
                      <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                        {match.ok ? meta.blurb : match.reason}
                      </p>
                    </div>

                    {match.ok ? (
                      <button
                        type="button"
                        onClick={() => toggleMatch(match.id)}
                        aria-pressed={included}
                        className={
                          included
                            ? 'inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800'
                            : 'inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-600'
                        }
                      >
                        {included ? (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" />
                            In split
                          </>
                        ) : (
                          <>
                            <X className="h-3 w-3" aria-hidden="true" />
                            Add
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">
                        No match
                      </span>
                    )}
                  </div>

                  {match.ok && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px]">
                      <span className="font-semibold text-slate-600">
                        {match.riderKm.toFixed(1)} km trip ·{' '}
                        {((match.riderKm / Math.max(0.1, split.totalKm)) * 100).toFixed(0)}% of
                        shared km
                      </span>
                      <span className="font-bold tabular-nums text-slate-900">
                        {formatRupees(
                          split.rows.find((row) => row.id === match.id)?.splitFare ?? 0,
                        )}{' '}
                        share
                      </span>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {matched.length === 0 && (
            <p className="mt-2 rounded-xl border border-dashed border-rose-200 bg-rose-50 px-3 py-2 text-xs text-slate-500">
              No verified female co-riders on this corridor yet. Turn the She-Pool off to see
              everyone nearby.
            </p>
          )}

          {overCapacity && (
            <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
              {riders} riders for {seats} seats — remove a co-rider or book a larger EV.
            </p>
          )}

          {isShared ? (
            <div className="mt-4 rounded-xl bg-slate-900 p-4 text-white">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wide text-slate-300 uppercase">
                <span>Per-km fare split</span>
                <span>
                  {formatRupees(split.base)} + {formatRupees(split.perKm)}/km
                </span>
              </div>

              <div className="mt-2 flex items-end justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                    Your share
                  </p>
                  <p className="text-3xl font-black tabular-nums tracking-tight">
                    {formatRupees(mine?.payable ?? 0)}
                  </p>
                </div>
                <p className="text-right text-[11px] text-slate-300">
                  {mine?.km.toFixed(1)} km ·{' '}
                  {((mine?.distanceShare ?? 0) * 100).toFixed(0)}% of {split.totalKm.toFixed(1)}{' '}
                  shared km
                  {(mine?.tip ?? 0) > 0 && (
                    <>
                      <br />
                      incl. {formatRupees(mine.tip)} tip
                    </>
                  )}
                </p>
              </div>

              <ul className="mt-3 space-y-1.5 border-t border-white/10 pt-2">
                {split.rows.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span
                      className={
                        row.isMe ? 'font-bold text-emerald-300' : 'font-medium text-slate-300'
                      }
                    >
                      {row.name}
                      {row.isMe ? ' (you)' : ''} · {row.km.toFixed(1)} km
                    </span>
                    <span className="flex items-center gap-2 font-mono">
                      <span className="text-slate-400">
                        {(row.distanceShare * 100).toFixed(0)}%
                      </span>
                      <span className="font-bold tabular-nums text-white">{formatRupees(row.splitFare)}</span>
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10px] text-slate-400">
                <span>
                  Pool {formatRupees(split.pool)} = {formatRupees(split.grossPool)} −{' '}
                  {formatRupees(split.discount)} ride-split
                </span>
                <span>{riders} riders</span>
              </div>
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800">
              Turn on sharing to lock the corridor split and pay only your distance share.
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tabular-nums text-emerald-800">
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              {co2Each.toFixed(2)} kg CO₂ saved per rider
            </span>
            <span className="text-[10px] font-semibold tabular-nums text-emerald-700">
              {co2Total.toFixed(2)} kg on this vehicle
            </span>
          </div>

          <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
            Split = shared pool × rider_km ÷ total_shared_km, with the base and per-km rates
            locked and tips never split. {CO2_FORMULA_NOTE}
          </p>
        </>
      )}
    </div>
  )
}
