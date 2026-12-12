import { Loader2, Receipt } from 'lucide-react'
import {
  VEHICLE_TYPES,
  computeFare,
  fareOptions,
  formatRupees,
} from '../lib/fare.js'

function Line({ label, value, tone = 'default' }) {
  const toneClass =
    tone === 'discount'
      ? 'text-emerald-700'
      : tone === 'muted'
        ? 'text-slate-500'
        : 'text-slate-700'

  return (
    <div className={`flex items-center justify-between text-xs ${toneClass}`}>
      <span>{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}

/**
 * Live fare window. It prices the current route for every vehicle type and
 * itemises the number the rider actually pays.
 */
export default function FareCard({
  distanceKm = 0,
  durationMin = 0,
  vehicleType = 'auto',
  isShared = false,
  onVehicleChange,
  isEstimating = false,
  hasRoute = true,
}) {
  const options = fareOptions({ distanceKm, durationMin, isShared })
  const breakdown =
    options.find((option) => option.id === vehicleType)?.fare ??
    computeFare({ distanceKm, durationMin, vehicleType, isShared })

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Receipt className="h-4 w-4 text-slate-500" />
          Fare estimate
        </h2>
        {isEstimating && (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Loader2 className="h-3 w-3 animate-spin" />
            Updating
          </span>
        )}
      </div>

      {!hasRoute ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
          Pick a pickup and a drop-off and the fare appears here instantly.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {VEHICLE_TYPES.map((vehicle) => {
              const option = options.find((item) => item.id === vehicle.id)
              const isActive = vehicle.id === vehicleType
              return (
                <button
                  key={vehicle.id}
                  type="button"
                  onClick={() => onVehicleChange?.(vehicle.id)}
                  aria-pressed={isActive}
                  className={`rounded-xl border p-2 text-left transition ${
                    isActive
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-900 hover:border-slate-400'
                  }`}
                >
                  <span className="block text-xs font-bold">{vehicle.label}</span>
                  <span
                    className={`block text-[10px] ${
                      isActive ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {vehicle.etaMin} min away
                  </span>
                  <span className="mt-1 block text-sm font-black">
                    {formatRupees(option?.fare.total)}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="mt-3 space-y-1 border-t border-slate-200 pt-3">
            <Line label="Trip distance" value={`${breakdown.distanceKm} km`} />
            <Line label="Trip time" value={`${breakdown.durationMin} min`} />
            <Line label="Base fare" value={formatRupees(breakdown.baseFare)} />
            <Line
              label={`Distance (${breakdown.distanceKm} km)`}
              value={formatRupees(breakdown.distanceFare)}
            />
            <Line
              label="Time charge"
              value={formatRupees(breakdown.timeFare)}
            />
            {breakdown.surgeMultiplier > 1 && (
              <Line
                label={`Peak-hour surge ×${breakdown.surgeMultiplier}`}
                value="applied"
                tone="muted"
              />
            )}
            {isShared && (
              <Line
                label="Ride-split discount"
                value={`− ${formatRupees(breakdown.sharedDiscount)}`}
                tone="discount"
              />
            )}
            <Line label="Platform fee" value={formatRupees(breakdown.platformFee)} />
            <Line label="GST (5%)" value={formatRupees(breakdown.gst)} />
          </div>

          <div className="mt-3 flex items-end justify-between border-t border-slate-200 pt-3">
            <span className="text-sm font-semibold text-slate-700">
              You pay
            </span>
            <span className="text-2xl font-black text-slate-900">
              {formatRupees(breakdown.total)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Locked at booking · no hidden changes after the driver accepts
          </p>
        </>
      )}
    </div>
  )
}
