import { useEffect, useState } from 'react'
import { Clock, MapPin } from 'lucide-react'
import Co2Badge from './Co2Badge.jsx'
import { listDriverRideHistory } from '../lib/api.js'
import { co2SavedFromRide } from '../lib/co2.js'

export default function DriverHistoryCard({ driverId }) {
  const [state, setState] = useState({ driverId: null, rows: [] })

  useEffect(() => {
    if (!driverId) return undefined
    let cancelled = false

    listDriverRideHistory(driverId)
      .then((rows) => {
        if (!cancelled) setState({ driverId, rows: rows ?? [] })
      })
      .catch(() => {
        if (!cancelled) setState({ driverId, rows: [] })
      })

    return () => {
      cancelled = true
    }
  }, [driverId])

  const loading = Boolean(driverId) && state.driverId !== driverId
  const rides = state.driverId === driverId ? state.rows : []

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Driver Ride History
        </h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
          {rides.length} trips
        </span>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-slate-500">Loading past trips…</p>
      ) : rides.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-6 text-center text-xs text-slate-500">
          No completed or cancelled trips yet.
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {rides.map((ride) => (
            <div
              key={ride.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  {ride.rider_name || 'Rider'}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    ride.status === 'completed'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  {ride.status}
                </span>
              </div>

              <div className="mt-2 space-y-1 text-slate-700">
                <p className="flex items-start gap-1.5 truncate">
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                  <span className="truncate">{ride.pickup_name}</span>
                </p>
                <p className="flex items-start gap-1.5 truncate">
                  <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-red-500" />
                  <span className="truncate">{ride.drop_name}</span>
                </p>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-600 uppercase">
                    {ride.vehicle_type}
                  </span>
                  <span className="text-slate-500">
                    {Number(ride.distance_km ?? 0).toFixed(1)} km
                  </span>
                  <Co2Badge saved={co2SavedFromRide(ride)} />
                </div>
                <span className="font-bold tabular-nums text-slate-900">
                  ₹{Math.round(Number(ride.total_fare) || 0)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}