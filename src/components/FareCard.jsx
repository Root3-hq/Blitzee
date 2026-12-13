import { useEffect, useMemo, useRef, useState } from 'react'
import { Bike, Car, CarTaxiFront, Leaf, ShieldCheck, UserRound, Users, Zap } from 'lucide-react'
import { co2SavedKg } from '../lib/co2.js'
import { DEFAULT_VEHICLE_TYPE, VEHICLE_TYPES } from '../lib/fare.js'

const SHARED_DISCOUNT_RATE = 0.38
const TIP_MIN = 0
const TIP_MAX = 50
const TIP_STEP = 10

// Indian rate cards (base pickup fare + per-kilometre charge) come from the
// shared fare module, so the selector, the corridor split card and backend.sql
// all charge the same numbers. EVs are listed first, on purpose.
const VEHICLES = VEHICLE_TYPES
const ECO_VEHICLES = VEHICLES.filter((option) => option.eco)
const STANDARD_VEHICLES = VEHICLES.filter((option) => !option.eco)

const VEHICLE_ICONS = {
  ev_auto: CarTaxiFront,
  ev_cab: Car,
  bike: Bike,
  auto: CarTaxiFront,
  cab: Car,
}

const rupee = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

function formatRupees(amount) {
  return `₹${rupee.format(Math.round(Number(amount) || 0))}`
}

function estimateFor(vehicle, distanceKm) {
  return Math.round(vehicle.base + vehicle.perKm * distanceKm)
}

export default function FareCard({
  distanceKm = 0,
  vehicleType,
  setVehicleType,
  isShared,
  setIsShared,
  tipAmount,
  setTipAmount,
  onFareChange,
}) {
  // Controlled by the parent when setters are supplied, self-contained otherwise.
  const [fallbackVehicleType, setFallbackVehicleType] = useState('ev_auto')
  const [fallbackShared, setFallbackShared] = useState(false)
  const [fallbackTipAmount, setFallbackTipAmount] = useState(0)

  const activeVehicleType = vehicleType ?? fallbackVehicleType
  const shared = Boolean(isShared ?? fallbackShared)
  const tip = Math.max(TIP_MIN, Math.round(Number(tipAmount ?? fallbackTipAmount) || 0))

  const updateVehicleType = setVehicleType ?? setFallbackVehicleType
  const updateShared = setIsShared ?? setFallbackShared
  const updateTipAmount = setTipAmount ?? setFallbackTipAmount

  const km = Number.isFinite(Number(distanceKm)) ? Math.max(0, Number(distanceKm)) : 0
  const vehicle =
    VEHICLES.find((option) => option.id === activeVehicleType) ??
    VEHICLES.find((option) => option.id === DEFAULT_VEHICLE_TYPE) ??
    VEHICLES[0]

  const fare = useMemo(() => {
    const baseFare = estimateFor(vehicle, km)
    const discount = shared ? Math.round(baseFare * SHARED_DISCOUNT_RATE) : 0
    return { baseFare, discount, tipAmount: tip, totalFare: baseFare - discount + tip }
  }, [vehicle, km, shared, tip])

  // Keep the latest callback without re-firing the fare effect when a parent
  // passes an inline arrow function on every render.
  const onFareChangeRef = useRef(onFareChange)
  useEffect(() => {
    onFareChangeRef.current = onFareChange
  }, [onFareChange])

  useEffect(() => {
    onFareChangeRef.current?.(fare)
  }, [fare])

  function renderVehicleOption(option) {
    const Icon = VEHICLE_ICONS[option.id] ?? Car
    const selected = option.id === vehicle.id
    const co2 = co2SavedKg({ km, vehicleType: option.id })

    return (
      <button
        key={option.id}
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={() => updateVehicleType(option.id)}
        className={`relative rounded-xl border px-2 py-2.5 text-center transition ${
          selected
            ? option.eco
              ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
              : 'border-slate-900 bg-slate-900 text-white shadow-sm'
            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
        }`}
      >
        {option.eco && (
          <span
            className={`absolute top-1 right-1 rounded px-1 py-0.5 text-[8px] font-black tracking-wide uppercase ${
              selected ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            Eco
          </span>
        )}
        <Icon
          className={`mx-auto h-5 w-5 ${
            selected ? 'text-white' : option.eco ? 'text-emerald-600' : 'text-slate-500'
          }`}
          aria-hidden="true"
        />
        <span className="mt-1 block text-xs font-semibold">{option.label}</span>
        <span className="mt-0.5 block text-sm font-bold tabular-nums">
          {formatRupees(estimateFor(option, km))}
        </span>
        <span
          className={`mt-0.5 block text-[10px] ${selected ? 'text-white/60' : 'text-slate-500'}`}
        >
          ₹{option.base} + ₹{option.perKm}/km
        </span>
        <span
          className={`mt-0.5 block text-[10px] font-semibold ${
            selected ? 'text-white/85' : 'text-emerald-700'
          }`}
        >
          {co2.toFixed(2)} kg CO₂ saved
        </span>
      </button>
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">Fare estimate</h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
          {km.toFixed(1)} km
        </span>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-emerald-900">Price Lock Guarantee</p>
          <p className="mt-0.5 text-xs leading-relaxed text-emerald-700">
            No surge traps. Driver sees exact payout before accepting.
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
          Choose a vehicle
        </h3>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-black tracking-wide text-white uppercase">
          <Leaf className="h-3 w-3" aria-hidden="true" />
          EV priority
        </span>
      </div>

      <div role="radiogroup" aria-label="EV vehicles" className="mt-2 grid grid-cols-2 gap-2">
        {ECO_VEHICLES.map((option) => renderVehicleOption(option))}
      </div>

      <div
        role="radiogroup"
        aria-label="Petrol vehicles"
        className="mt-2 grid grid-cols-3 gap-2"
      >
        {STANDARD_VEHICLES.map((option) => renderVehicleOption(option))}
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Users className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Commuter Ride-Split
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Share the corridor and{' '}
              <span className="font-semibold text-emerald-700">save 38%</span> on the base fare.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={shared}
            aria-label="Commuter Ride-Split"
            onClick={() => updateShared(!shared)}
            className={
              shared
                ? 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-emerald-600 transition'
                : 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300 transition'
            }
          >
            <span
              className={
                shared
                  ? 'inline-block h-4 w-4 translate-x-6 rounded-full bg-white shadow transition'
                  : 'inline-block h-4 w-4 translate-x-1 rounded-full bg-white shadow transition'
              }
            />
          </button>
        </div>

        {shared && (
          <div className="mt-2.5 space-y-1.5">
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2">
              <UserRound
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <p className="text-xs font-medium text-emerald-800">
                Matched with verified riders along your corridor
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                Pickup ≤ 1.0 km
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                Drop ≤ 1.0 km / on corridor
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Zap className="h-4 w-4 text-amber-500" aria-hidden="true" />
            Speed-Up Tip / Bid
          </p>
          <span className="rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white">
            {formatRupees(tip)}
          </span>
        </div>
        <input
          type="range"
          min={TIP_MIN}
          max={TIP_MAX}
          step={TIP_STEP}
          value={Math.min(TIP_MAX, tip)}
          onChange={(event) => updateTipAmount(Number(event.target.value))}
          aria-label="Speed-up tip"
          className="mt-2.5 w-full cursor-pointer accent-slate-900"
        />
        <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
          <span>₹0</span>
          <span>Optional</span>
          <span>₹50</span>
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-slate-900 p-4 text-white tabular-nums">
        <div className="flex items-center justify-between gap-3 text-xs text-slate-300">
          <span>
            {vehicle.label} · ₹{vehicle.base} + ₹{vehicle.perKm}/km
          </span>
          <span className="font-semibold text-white">{formatRupees(fare.baseFare)}</span>
        </div>
        {shared && (
          <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-emerald-300">
            <span>Ride-split discount (38%)</span>
            <span className="font-semibold">−{formatRupees(fare.discount)}</span>
          </div>
        )}
        {fare.tipAmount > 0 && (
          <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-slate-300">
            <span>Speed-up tip</span>
            <span className="font-semibold text-white">{formatRupees(fare.tipAmount)}</span>
          </div>
        )}
        <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-emerald-300">
          <span className="inline-flex items-center gap-1">
            <Leaf className="h-3 w-3" aria-hidden="true" />
            CO₂ saved vs solo petrol car
          </span>
          <span className="font-semibold">
            {co2SavedKg({ km, vehicleType: vehicle.id }).toFixed(2)} kg
          </span>
        </div>
        <div className="mt-3 flex items-end justify-between gap-3 border-t border-white/10 pt-3">
          <span className="text-xs font-medium text-slate-300">
            {shared ? 'Your per-person fare' : 'Total fare'}
          </span>
          <span className="text-xl font-bold tracking-tight">{formatRupees(fare.totalFare)}</span>
        </div>
      </div>
    </div>
  )
}