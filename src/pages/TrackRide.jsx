import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Car,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  MapPin,
  ShieldAlert,
} from 'lucide-react'
import LiveMap from '../components/LiveMap.jsx'
import SafetyShield from '../components/SafetyShield.jsx'
import { describeApiError, getDriver, getPin, getRide } from '../lib/api.js'
import { formatRupees } from '../lib/fare.js'
import { getRoute } from '../lib/routing.js'
import { supabase } from '../lib/supabase.js'

const STATUS_STEPS = [
  { id: 'requested', label: 'Looking for a driver' },
  { id: 'accepted', label: 'Driver on the way' },
  { id: 'in_progress', label: 'Trip in progress' },
  { id: 'completed', label: 'Trip completed' },
]

function statusIndex(status) {
  return STATUS_STEPS.findIndex((step) => step.id === status)
}

export default function TrackRide() {
  const { rideId } = useParams()

  const [ride, setRide] = useState(null)
  const [pin, setPin] = useState('')
  const [driver, setDriver] = useState(null)
  const [routeCoords, setRouteCoords] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  // Load the ride, then follow every driver update on it.
  useEffect(() => {
    let ignore = false

    async function loadRide() {
      setLoading(true)
      try {
        const data = await getRide(rideId)
        if (!ignore) setRide(data)
      } catch (error) {
        if (!ignore) setErrorMsg(describeApiError(error))
      } finally {
        if (!ignore) setLoading(false)
      }
    }

    loadRide()

    const channel = supabase
      .channel(`ride-${rideId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rides',
          filter: `id=eq.${rideId}`,
        },
        (payload) => setRide(payload.new),
      )
      .subscribe()

    return () => {
      ignore = true
      supabase.removeChannel(channel)
    }
  }, [rideId])

  // Driver profile for the accepted ride.
  useEffect(() => {
    if (!ride?.driver_id) return

    let ignore = false
    getDriver(ride.driver_id)
      .then((data) => {
        if (!ignore) setDriver(data ?? null)
      })
      .catch(() => {
        if (!ignore) setDriver(null)
      })

    return () => {
      ignore = true
    }
  }, [ride?.driver_id])

  // The start PIN lives in ride_pins, which only the rider of the ride can read.
  useEffect(() => {
    if (ride?.status !== 'accepted') return

    let ignore = false
    getPin(rideId)
      .then((value) => {
        if (!ignore) setPin(value)
      })
      .catch(() => {
        if (!ignore) setPin('')
      })

    return () => {
      ignore = true
    }
  }, [rideId, ride?.status])

  // Road route for the trip itself.
  useEffect(() => {
    if (
      ride?.pickup_lat == null ||
      ride?.pickup_lng == null ||
      ride?.drop_lat == null ||
      ride?.drop_lng == null
    ) {
      return
    }

    let ignore = false
    getRoute(
      { lat: ride.pickup_lat, lng: ride.pickup_lng },
      { lat: ride.drop_lat, lng: ride.drop_lng },
    ).then((next) => {
      if (!ignore) setRouteCoords(next.coords)
    })

    return () => {
      ignore = true
    }
  }, [ride?.pickup_lat, ride?.pickup_lng, ride?.drop_lat, ride?.drop_lng])

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm font-medium text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your ride…
      </div>
    )
  }

  if (errorMsg || !ride) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        <p className="font-semibold">{errorMsg || 'Ride not found.'}</p>
        <Link
          to="/rider"
          className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Book another ride
        </Link>
      </div>
    )
  }

  const currentStep = statusIndex(ride.status)
  const driverPos =
    ride.driver_lat != null && ride.driver_lng != null
      ? { lat: ride.driver_lat, lng: ride.driver_lng }
      : null

  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="order-2 lg:order-1">
        <LiveMap
          pickup={{
            lat: ride.pickup_lat,
            lng: ride.pickup_lng,
            name: ride.pickup_name,
          }}
          drop={{ lat: ride.drop_lat, lng: ride.drop_lng, name: ride.drop_name }}
          driverPos={driverPos}
          routeCoords={routeCoords}
          isOffRoute={Boolean(ride.off_route_alert)}
          heightClass="h-[340px] sm:h-[440px] lg:h-[calc(100vh-9rem)] lg:max-h-[720px]"
        />
      </div>

      <div className="order-1 flex flex-col gap-4 lg:order-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900">Tracking ride</h1>
            <span className="rounded-full bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white uppercase">
              {ride.status.replace('_', ' ')}
            </span>
          </div>

          <ol className="mt-4 space-y-2.5">
            {STATUS_STEPS.map((step, index) => {
              const isDone = currentStep >= index && currentStep !== -1
              const isCancelled = ride.status === 'cancelled'
              return (
                <li key={step.id} className="flex items-center gap-2.5 text-xs">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      isDone && !isCancelled
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-slate-300 bg-white text-slate-400'
                    }`}
                  >
                    {isDone && !isCancelled ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <Clock className="h-3 w-3" />
                    )}
                  </span>
                  <span
                    className={
                      isDone && !isCancelled
                        ? 'font-semibold text-slate-900'
                        : 'text-slate-500'
                    }
                  >
                    {step.label}
                  </span>
                </li>
              )
            })}
          </ol>

          {ride.status === 'cancelled' && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {ride.cancel_reason || 'This ride was cancelled.'}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="space-y-2 text-xs text-slate-700">
            <p className="flex items-start gap-2">
              <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
              <span>
                <strong>Pickup:</strong> {ride.pickup_name}
              </span>
            </p>
            <p className="flex items-start gap-2">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-red-500" />
              <span>
                <strong>Drop:</strong> {ride.drop_name}
              </span>
            </p>
          </div>

          <div className="mt-3 flex items-end justify-between border-t border-slate-200 pt-3">
            <span className="text-xs font-semibold text-slate-600">
              {ride.distance_km} km · {String(ride.vehicle_type).toUpperCase()}
            </span>
            <span className="text-xl font-black text-slate-900">
              {formatRupees(ride.total_fare)}
            </span>
          </div>

          {ride.status === 'accepted' && pin && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 uppercase">
                <KeyRound className="h-3.5 w-3.5" />
                Share this PIN
              </span>
              <span className="font-mono text-lg font-black tracking-[0.3em] text-amber-900">
                {pin}
              </span>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            Driver
          </p>
          {driver ? (
            <div className="mt-1.5 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">{driver.name}</p>
                <p className="flex items-center gap-1 text-[11px] text-slate-500">
                  <Car className="h-3 w-3" />
                  {driver.vehicle_number} · {driver.vehicle_type}
                </p>
              </div>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                {driver.reliability_score}%
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-500">
              {ride.status === 'requested'
                ? 'Waiting for a driver to accept…'
                : 'Driver details unavailable.'}
            </p>
          )}

          {driverPos && (
            <p className="mt-3 border-t border-slate-200 pt-2.5 font-mono text-[11px] text-slate-600">
              Live: {Number(driverPos.lat).toFixed(5)},{' '}
              {Number(driverPos.lng).toFixed(5)}
            </p>
          )}
        </div>

        {ride.off_route_alert && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            Route deviation detected. Safety Shield has been notified.
          </div>
        )}

        <SafetyShield />
      </div>
    </section>
  )
}
