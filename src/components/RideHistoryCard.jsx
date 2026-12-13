import { useEffect, useState } from 'react'
import { History, Loader2 } from 'lucide-react'
import { describeApiError, rideHistory } from '../lib/api.js'
import { co2SavedFromRide } from '../lib/co2.js'
import { formatRupees } from '../lib/fare.js'

const ROW_LIMIT = 6
const STATUS_LABELS = {
  requested: 'Searching',
  accepted: 'Assigned',
  in_progress: 'Live',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

function formatWhen(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

/**
 * Ride history with the CO₂ Saved (kg) column. The value comes from
 * rides.co2_saved_kg when the migration has run, and is recomputed from
 * distance + vehicle type otherwise, so the column is never blank.
 */
export default function RideHistoryCard() {
  const [rides, setRides] = useState([])
  const [state, setState] = useState('loading')
  const [note, setNote] = useState('')

  useEffect(() => {
    let cancelled = false

    rideHistory()
      .then((rows) => {
        if (cancelled) return
        setRides(Array.isArray(rows) ? rows : [])
        setState('ready')
      })
      .catch((error) => {
        if (cancelled) return
        setNote(describeApiError(error))
        setState('error')
      })

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Ride history
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            Recent trips &amp; CO₂ saved
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
          {rides.length} trips
        </span>
      </div>

      {state === 'loading' && (
        <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Loading your trips…
        </p>
      )}

      {state === 'error' && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
          {note || 'Ride history is unavailable for this session.'}
        </p>
      )}

      {state === 'ready' && rides.length === 0 && (
        <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-[11px] text-slate-500">
          No trips on this account yet — completed rides appear here with their CO₂ saved.
        </p>
      )}

      {state === 'ready' && rides.length > 0 && (
        <div className="mt-3 -mx-1 overflow-x-auto px-1">
          <table className="w-full min-w-[460px] border-collapse text-left text-xs">
            <thead>
              <tr className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
                <th scope="col" className="py-1.5 pr-2 font-bold">
                  Trip
                </th>
                <th scope="col" className="px-2 py-1.5 font-bold">
                  Vehicle
                </th>
                <th scope="col" className="px-2 py-1.5 text-right font-bold">
                  km
                </th>
                <th scope="col" className="px-2 py-1.5 text-right font-bold">
                  Fare
                </th>
                <th scope="col" className="py-1.5 pl-2 text-right font-bold text-emerald-700">
                  CO₂ Saved (kg)
                </th>
              </tr>
            </thead>
            <tbody>
              {rides.slice(0, ROW_LIMIT).map((ride) => (
                <tr key={ride.id} className="border-t border-slate-100">
                  <td className="py-2 pr-2">
                    <p className="max-w-[150px] truncate font-semibold text-slate-900">
                      {ride.drop_name || ride.pickup_name || 'Trip'}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {formatWhen(ride.created_at)} ·{' '}
                      {STATUS_LABELS[ride.status] ?? ride.status}
                    </p>
                  </td>
                  <td className="px-2 py-2 font-medium text-slate-600 uppercase">
                    {String(ride.vehicle_type || 'auto')}
                  </td>
                  <td className="px-2 py-2 text-right font-mono text-slate-700">
                    {Number(ride.distance_km ?? 0).toFixed(1)}
                  </td>
                  <td className="px-2 py-2 text-right font-semibold text-slate-900">
                    {formatRupees(ride.total_fare)}
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                      {co2SavedFromRide(ride).toFixed(2)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-[10px] leading-relaxed text-slate-400">
        CO₂ Saved compares each trip with the same distance in a solo petrol car, divided by
        the riders on board. Stored in rides.co2_saved_kg when the migration has run, otherwise
        computed in the browser from distance and vehicle type.
      </p>
    </div>
  )
}
