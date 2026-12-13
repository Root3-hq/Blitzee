import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Loader2,
  Navigation,
  Route as RouteIcon,
  Users,
} from 'lucide-react'
import FareCard from '../components/FareCard.jsx'
import LiveMap from '../components/LiveMap.jsx'
import LocationSearch from '../components/LocationSearch.jsx'
import { bookRide, describeApiError, getProfile, updateProfile } from '../lib/api.js'
import { useAuth } from '../lib/auth.js'
import { DEFAULT_VEHICLE_TYPE, computeFare, formatRupees } from '../lib/fare.js'
import { reverseGeocode } from '../lib/geo.js'
import { getRoute } from '../lib/routing.js'

const TIP_OPTIONS = [0, 10, 20, 30]
const EMPTY_ROUTE = { coords: [], distanceKm: 0, durationMin: 0 }

export default function Rider() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [pickup, setPickup] = useState(null)
  const [drop, setDrop] = useState(null)
  const [activeField, setActiveField] = useState('pickup')
  const [vehicleType, setVehicleType] = useState(DEFAULT_VEHICLE_TYPE)
  const [isShared, setIsShared] = useState(false)
  const [tipAmount, setTipAmount] = useState(0)
  const [riderName, setRiderName] = useState('')
  const [profileName, setProfileName] = useState('')

  const [routeResult, setRouteResult] = useState(null)
  const [isBooking, setIsBooking] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const hasRoute = Boolean(pickup && drop)
  const routeKey = hasRoute
    ? `${pickup.lat},${pickup.lng}->${drop.lat},${drop.lng}`
    : ''
  const route =
    routeResult && routeResult.key === routeKey ? routeResult : EMPTY_ROUTE
  const isRouting = hasRoute && routeResult?.key !== routeKey

  // Any change to either end re-routes and re-prices the trip.
  useEffect(() => {
    if (!pickup || !drop) return

    const key = `${pickup.lat},${pickup.lng}->${drop.lat},${drop.lng}`
    let ignore = false

    getRoute(
      { lat: pickup.lat, lng: pickup.lng },
      { lat: drop.lat, lng: drop.lng },
    ).then((next) => {
      if (!ignore) setRouteResult({ key, ...next })
    })

    return () => {
      ignore = true
    }
  }, [pickup, drop])

  // Prefill the name the database keeps for this phone number.
  useEffect(() => {
    if (!user?.id) return

    let ignore = false
    getProfile()
      .then((profile) => {
        if (ignore) return
        setProfileName(profile.full_name ?? '')
        setRiderName((current) => current || profile.full_name || '')
      })
      .catch(() => {
        // No profile row yet: the auth trigger creates one on first sign-up.
      })

    return () => {
      ignore = true
    }
  }, [user?.id])

  const breakdown = computeFare({
    distanceKm: route.distanceKm,
    durationMin: route.durationMin,
    vehicleType,
    isShared,
    tipAmount,
  })


  // Tapping the map pins the field the rider is currently filling in.
  async function handleMapPick({ lat, lng }) {
    setErrorMsg('')
    const fallback = { name: 'Dropped pin', lat, lng }
    const place = (await reverseGeocode(lat, lng)) ?? fallback
    const next = { ...place, lat, lng, name: place.name || 'Dropped pin' }

    if (activeField === 'pickup') setPickup(next)
    else setDrop(next)
  }

  async function handleRequestRide() {
    if (!pickup || !drop || isBooking) return

    setIsBooking(true)
    setErrorMsg('')

    try {
      const trimmed = riderName.trim()
      if (trimmed && trimmed !== profileName) {
        await updateProfile(user.id, { full_name: trimmed })
        setProfileName(trimmed)
      }

      // The database prices the ride, issues the start PIN and stores both.
      const ride = await bookRide({
        pickup,
        drop,
        distanceKm: route.distanceKm,
        vehicleType,
        isShared,
        tip: tipAmount,
      })

      navigate(`/track/${ride.id}`)
    } catch (error) {
      setErrorMsg(describeApiError(error))
      setIsBooking(false)
    }
  }

  return (
    <section className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Book a ride</h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Type a place to pin it, or tap the map to drop a pin.
            </p>
          </div>

          <LocationSearch
            label="Pickup"
            placeholder="Search pickup point"
            value={pickup}
            accent="emerald"
            onFocus={() => setActiveField('pickup')}
            onSelect={(place) => {
              setActiveField('drop')
              setPickup(place)
            }}
            onClear={() => setPickup(null)}
          />

          <LocationSearch
            label="Drop-off"
            placeholder="Where to?"
            value={drop}
            accent="rose"
            onFocus={() => setActiveField('drop')}
            onSelect={setDrop}
            onClear={() => setDrop(null)}
          />

          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600">
            <Navigation className="h-3.5 w-3.5 text-slate-500" />
            {route.distanceKm > 0 ? (
              <>
                {route.distanceKm} km
                <span className="text-slate-300">|</span>
                {route.durationMin} min
                <span className="text-slate-300">|</span>
                {isRouting ? 'recalculating…' : 'OSRM road route'}
              </>
            ) : (
              'Distance and time appear once both ends are pinned'
            )}
          </div>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Rider name
            </span>
            <input
              type="text"
              value={riderName}
              onChange={(event) => setRiderName(event.target.value)}
              placeholder="Name the driver will see"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-900"
            />
          </label>

          <button
            type="button"
            onClick={() => setIsShared((value) => !value)}
            aria-pressed={isShared}
            className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm transition ${
              isShared
                ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            <span className="flex items-center gap-2 font-semibold">
              <Users className="h-4 w-4" />
              Share this ride
            </span>
            <span className="text-[11px] font-bold">
              {isShared ? '25% off applied' : 'Save 25%'}
            </span>
          </button>

          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Add a tip
            </span>
            <div className="flex gap-2">
              {TIP_OPTIONS.map((tip) => (
                <button
                  key={tip}
                  type="button"
                  onClick={() => setTipAmount(tip)}
                  aria-pressed={tipAmount === tip}
                  className={`flex-1 rounded-xl border px-2 py-2 text-xs font-bold transition ${
                    tipAmount === tip
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                  }`}
                >
                  {tip === 0 ? 'No tip' : formatRupees(tip)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <FareCard
          distanceKm={route.distanceKm}
          durationMin={route.durationMin}
          vehicleType={vehicleType}
          isShared={isShared}
          onVehicleChange={setVehicleType}
          isEstimating={isRouting}
          hasRoute={hasRoute}
        />

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          onClick={handleRequestRide}
          disabled={!hasRoute || isRouting || isBooking}
          className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBooking ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending to drivers…
            </>
          ) : (
            <>
              <RouteIcon className="h-4 w-4" />
              {hasRoute
                ? `Request ride · ${formatRupees(breakdown.total)}`
                : 'Pin both locations to request'}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>

      <div className="lg:sticky lg:top-20">
        <LiveMap
          pickup={pickup}
          drop={drop}
          routeCoords={route.coords}
          isRouting={isRouting}
          onMapPick={handleMapPick}
          heightClass="h-[320px] sm:h-[420px] lg:h-[calc(100vh-9rem)] lg:max-h-[720px]"
        />

        <p className="mt-2 text-[11px] text-slate-500">
          Tap the map to pin the{' '}
          <span className="font-semibold text-slate-700">
            {activeField === 'pickup' ? 'pickup' : 'drop-off'}
          </span>{' '}
          · focus a field above to switch
        </p>
      </div>
    </section>
  )
}
