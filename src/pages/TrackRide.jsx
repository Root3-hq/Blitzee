import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Leaf,
  Loader2,
  MapPin,
  PhoneCall,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Users,
} from 'lucide-react'
import LiveMap from '../components/LiveMap.jsx'
import SplitFareCard from '../components/SplitFareCard.jsx'
import { getDriver, getPin, raiseSos } from '../lib/api.js'
import { CO2_FORMULA_NOTE, co2SavedFromRide } from '../lib/co2.js'
import { formatRupees } from '../lib/fare.js'
import { getRoute } from '../lib/routing.js'
import { cacheRideSnapshot, liveTrackUrl, loadTrackedRide } from '../lib/rideShare.js'
import { supabase } from '../lib/supabase.js'

const STATUS_STEPS = [
  { id: 'requested', label: 'Looking for a driver' },
  { id: 'accepted', label: 'Driver on the way' },
  { id: 'in_progress', label: 'Trip in progress' },
  { id: 'completed', label: 'Trip completed' },
]

const STATUS_META = {
  requested: { label: 'Searching for a driver', chip: 'bg-amber-100 text-amber-800' },
  accepted: { label: 'Driver assigned', chip: 'bg-blue-100 text-blue-800' },
  in_progress: { label: 'Trip live', chip: 'bg-emerald-100 text-emerald-800' },
  completed: { label: 'Trip completed', chip: 'bg-slate-900 text-white' },
  cancelled: { label: 'Ride cancelled', chip: 'bg-red-100 text-red-700' },
}

// The start PIN lives in ride_pins, so the dashboard only reports its state.
const PIN_STATE = {
  requested: {
    badge: 'Not issued',
    label: 'Start PIN not issued yet',
    detail: 'The 4-digit PIN is generated once a driver accepts the ride.',
    card: 'border-slate-200 bg-white',
  },
  accepted: {
    badge: 'Awaiting driver',
    label: 'PIN issued — not verified',
    detail: 'The trip starts only after the driver enters the rider PIN.',
    card: 'border-amber-200 bg-amber-50',
  },
  in_progress: {
    badge: 'Verified',
    label: 'PIN verified — trip started',
    detail: 'The driver entered the correct PIN before the trip began.',
    card: 'border-emerald-200 bg-emerald-50',
  },
  completed: {
    badge: 'Verified',
    label: 'PIN verified — trip completed',
    detail: 'This trip started with the rider PIN and has finished.',
    card: 'border-slate-200 bg-white',
  },
  cancelled: {
    badge: 'Not verified',
    label: 'PIN never verified',
    detail: 'The ride was cancelled before the trip started.',
    card: 'border-red-200 bg-red-50',
  },
}

const ACTIVE_STATUSES = ['accepted', 'in_progress']
const DEVIATION_METERS = 450
const AUTO_ALERT_SECONDS = 15
const COPY_RESET_MS = 2500
// Nudges the demo marker roughly 450 m off the planned path.
const OFF_ROUTE_SHIFT_DEG = 0.003

function statusIndex(status) {
  return STATUS_STEPS.findIndex((step) => step.id === status)
}

export default function TrackRide() {
  const { rideId } = useParams()
  const [searchParams] = useSearchParams()

  const [ride, setRide] = useState(null)
  const [source, setSource] = useState('supabase')
  const [sourceNote, setSourceNote] = useState('')
  const [pin, setPin] = useState('')
  const [driver, setDriver] = useState(null)
  const [routeCoords, setRouteCoords] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  const [copyState, setCopyState] = useState('idle')
  const [splitChoice, setSplitChoice] = useState('auto')
  const [splitRiders, setSplitRiders] = useState(3)

  const [deviation, setDeviation] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(AUTO_ALERT_SECONDS)
  const [autoAlerted, setAutoAlerted] = useState(false)
  const [markedSafe, setMarkedSafe] = useState(false)
  const [sosState, setSosState] = useState('idle')
  const [sosBusy, setSosBusy] = useState(false)

  const copyTimerRef = useRef(null)

  // Load the ride (Supabase, then the saved snapshot, then the link, then demo),
  // and follow every driver update on it.
  useEffect(() => {
    let ignore = false

    async function loadRide() {
      setLoading(true)
      try {
        const result = await loadTrackedRide(rideId, searchParams)
        if (ignore) return
        setRide(result.ride)
        setSource(result.source)
        setSourceNote(result.note)
        setErrorMsg('')
      } catch (error) {
        if (!ignore) setErrorMsg(error?.message || 'Could not load this ride.')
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
        (payload) => {
          const next = payload?.new
          if (!next) return
          setRide(next)
          cacheRideSnapshot(next)
        },
      )
      .subscribe()

    return () => {
      ignore = true
      supabase.removeChannel(channel)
    }
  }, [rideId, searchParams])

  // Driver profile for the accepted ride (the public link cannot always read it).
  useEffect(() => {
    if (!ride?.driver_id) return undefined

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
    if (!ride?.id || ride.status !== 'accepted') return undefined

    let ignore = false
    getPin(ride.id)
      .then((value) => {
        if (!ignore) setPin(value)
      })
      .catch(() => {
        if (!ignore) setPin('')
      })

    return () => {
      ignore = true
    }
  }, [ride?.id, ride?.status])

  // Road route for the trip itself.
  useEffect(() => {
    if (
      ride?.pickup_lat == null ||
      ride?.pickup_lng == null ||
      ride?.drop_lat == null ||
      ride?.drop_lng == null
    ) {
      return undefined
    }

    let ignore = false
    getRoute(
      { lat: Number(ride.pickup_lat), lng: Number(ride.pickup_lng) },
      { lat: Number(ride.drop_lat), lng: Number(ride.drop_lng) },
    ).then((next) => {
      if (!ignore) setRouteCoords(next.coords)
    })

    return () => {
      ignore = true
    }
  }, [ride?.pickup_lat, ride?.pickup_lng, ride?.drop_lat, ride?.drop_lng])

  // The demo countdown that would auto-alert emergency contacts.
  useEffect(() => {
    if (!deviation || autoAlerted) return undefined

    const timer = setInterval(() => {
      setSecondsLeft((current) => (current > 0 ? current - 1 : 0))
    }, 1000)

    return () => clearInterval(timer)
  }, [deviation, autoAlerted])

  useEffect(() => {
    if (!deviation || autoAlerted || secondsLeft > 0) return undefined

    const timer = setTimeout(() => setAutoAlerted(true), 0)
    return () => clearTimeout(timer)
  }, [deviation, autoAlerted, secondsLeft])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  function handleCopyLink() {
    const url = liveTrackUrl(rideId)

    const showCopied = () => {
      setCopyState('copied')
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => {
        setCopyState((current) => (current === 'copied' ? 'idle' : current))
      }, COPY_RESET_MS)
    }

    if (!navigator.clipboard?.writeText) {
      setCopyState('manual')
      return
    }

    navigator.clipboard.writeText(url).then(showCopied).catch(() => setCopyState('manual'))
  }

  function handleSimulateDeviation() {
    setDeviation(true)
    setSecondsLeft(AUTO_ALERT_SECONDS)
    setAutoAlerted(false)
    setMarkedSafe(false)
    setSosState('idle')
  }

  function handleImSafe() {
    setDeviation(false)
    setSecondsLeft(AUTO_ALERT_SECONDS)
    setAutoAlerted(false)
    setMarkedSafe(true)
  }

  async function handleTriggerSos() {
    if (sosBusy) return

    setSosBusy(true)
    const lat = ride?.driver_lat ?? ride?.pickup_lat ?? null
    const lng = ride?.driver_lng ?? ride?.pickup_lng ?? null

    try {
      await raiseSos(rideId, lat, lng)
      setSosState('sent')
    } catch {
      // A read-only public view has no session, so only the preview is possible.
      setSosState('preview')
    } finally {
      setSosBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm font-medium text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading this ride…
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

  const statusMeta = STATUS_META[ride.status] ?? STATUS_META.requested
  const pinState = PIN_STATE[ride.status] ?? PIN_STATE.requested
  const currentStep = statusIndex(ride.status)
  const isActiveRide = ACTIVE_STATUSES.includes(ride.status)
  const splitOpen = splitChoice === 'auto' ? Boolean(ride.is_shared) : splitChoice === 'open'
  const shareUrl = liveTrackUrl(rideId)
  const shortId = String(rideId ?? '').slice(0, 8)
  const vehicleLabel = String(ride.vehicle_type || 'auto').toUpperCase()
  const co2Saved = co2SavedFromRide(ride)

  const livePos =
    ride.driver_lat != null && ride.driver_lng != null
      ? { lat: Number(ride.driver_lat), lng: Number(ride.driver_lng) }
      : null

  // The demo shifts the marker so the banner and the map tell the same story.
  const mapDriverPos =
    deviation && livePos
      ? {
          lat: livePos.lat + OFF_ROUTE_SHIFT_DEG,
          lng: livePos.lng + OFF_ROUTE_SHIFT_DEG,
        }
      : livePos

  const driverName = driver?.name || ride.driver_name || ''
  const vehicleNumber = driver?.vehicle_number || ride.vehicle_number || ''

  const sosMessage =
    sosState === 'sent'
      ? 'SOS logged to the Blitzee safety log. Share the live link so your contacts can follow the trip.'
      : sosState === 'preview'
        ? 'SOS preview only — this read-only view cannot write to the safety log. Call 112 in a real emergency.'
        : ''

  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="order-2 flex flex-col gap-3 lg:order-1">
        <LiveMap
          pickup={{
            lat: ride.pickup_lat,
            lng: ride.pickup_lng,
            name: ride.pickup_name,
          }}
          drop={{ lat: ride.drop_lat, lng: ride.drop_lng, name: ride.drop_name }}
          driverPos={mapDriverPos}
          routeCoords={routeCoords}
          isOffRoute={deviation || Boolean(ride.off_route_alert)}
          heightClass="h-[300px] sm:h-[420px] lg:h-[calc(100vh-9rem)] lg:max-h-[720px]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-3 w-3 text-slate-400" aria-hidden="true" />
            {livePos ? 'Live driver marker' : 'Waiting for the driver GPS'}
          </span>
          <span className="font-mono text-slate-500">
            {livePos
              ? `${livePos.lat.toFixed(5)}, ${livePos.lng.toFixed(5)}`
              : 'no position yet'}
          </span>
        </div>
      </div>

      <div className="order-1 flex flex-col gap-4 lg:order-2">
        {deviation && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-red-500 bg-red-600 p-4 text-white shadow-lg"
          >
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-black tracking-wide uppercase">
                    Demo
                  </span>
                  <p className="text-sm leading-snug font-black">
                    Off-route movement detected — {DEVIATION_METERS}m from planned OSRM path
                  </p>
                </div>

                <p className="mt-1 text-xs font-medium text-red-50">
                  {autoAlerted
                    ? 'Auto-alert preview fired: your emergency contacts would be notified now.'
                    : `Auto-alerting your emergency contacts in ${secondsLeft}s.`}
                </p>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-1000 ease-linear"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (secondsLeft / AUTO_ALERT_SECONDS) * 100),
                      )}%`,
                    }}
                  />
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleImSafe}
                    className="rounded-xl bg-white px-3 py-2.5 text-xs font-bold text-red-700 transition hover:bg-red-50"
                  >
                    I&apos;m Safe (Dismiss)
                  </button>
                  <button
                    type="button"
                    onClick={handleTriggerSos}
                    disabled={sosBusy}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {sosBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Siren className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Trigger SOS &amp; Notify Contacts
                  </button>
                </div>

                {sosMessage && (
                  <p
                    role="status"
                    className="mt-2 rounded-lg bg-black/20 px-2.5 py-2 text-[11px] font-semibold text-white"
                  >
                    {sosMessage}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {markedSafe && !deviation && (
          <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            You marked yourself safe. The safety alert was dismissed on this device.
          </div>
        )}

        {source !== 'supabase' && sourceNote && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed font-medium text-amber-900">
            {sourceNote}
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Live safety dashboard
              </p>
              <h1 className="mt-1 truncate text-xl font-bold tracking-tight text-slate-900">
                {statusMeta.label}
              </h1>
              <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                Ride {shortId} · read-only
              </p>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase ${statusMeta.chip}`}
            >
              {ride.status === 'in_progress' && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" aria-hidden="true" />
              )}
              {String(ride.status).replace('_', ' ')}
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
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start gap-2">
              <span
                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  Pickup
                </p>
                <p className="truncate text-sm font-medium text-slate-900">
                  {ride.pickup_name || 'Pickup'}
                </p>
              </div>
            </div>
            <div
              className="ml-[3px] h-4 w-px border-l border-dashed border-slate-300"
              aria-hidden="true"
            />
            <div className="flex items-start gap-2">
              <span
                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-500"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  Drop-off
                </p>
                <p className="truncate text-sm font-medium text-slate-900">
                  {ride.drop_name || 'Drop-off'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <span className="text-xs font-semibold text-slate-600">
              {Number(ride.distance_km ?? 0).toFixed(1)} km · {vehicleLabel}
            </span>
            <span className="text-xl font-black text-slate-900">
              {formatRupees(ride.total_fare)}
            </span>
          </div>

          {ride.is_shared && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Shared ride
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Safe-Split Active
              </span>
            </div>
          )}

        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-emerald-700 uppercase">
                <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
                CO₂ saved
              </p>
              <p className="mt-1 text-2xl font-black tracking-tight text-emerald-900">
                {co2Saved.toFixed(2)} kg
              </p>
              <p className="mt-0.5 text-xs font-medium text-emerald-800">
                {Number(ride.distance_km ?? 0).toFixed(1)} km · {vehicleLabel}
                {ride.is_shared ? ' · shared ride' : ' · solo trip'}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold tracking-wide text-emerald-700 uppercase">
              vs petrol car
            </span>
          </div>
          <p className="mt-3 border-t border-emerald-200 pt-2.5 text-[10px] leading-relaxed text-emerald-700">
            {CO2_FORMULA_NOTE}
          </p>
        </div>

        <div className={`rounded-2xl border p-5 shadow-sm ${pinState.card}`}>
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Start PIN verification
            </p>
            <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-700 uppercase">
              {pinState.badge}
            </span>
          </div>

          <p className="mt-2 text-sm font-semibold text-slate-900">{pinState.label}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{pinState.detail}</p>

          {pin && ride.status === 'accepted' && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-300 bg-white px-3 py-2">
              <span className="text-[11px] font-bold tracking-wide text-amber-900 uppercase">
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
            Driver &amp; vehicle
          </p>

          {driverName || driver ? (
            <div className="mt-2 flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-bold text-white">
                {(driverName || 'D').charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">
                  {driverName || 'Assigned driver'}
                </p>
                <p className="flex items-center gap-1 truncate text-[11px] text-slate-500">
                  <Car className="h-3 w-3" aria-hidden="true" />
                  {vehicleNumber || `${vehicleLabel} · plate shared on call`}
                </p>
              </div>
              {driver?.reliability_score != null && (
                <span className="ml-auto shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                  {driver.reliability_score}%
                </span>
              )}
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500">
              {ride.status === 'requested'
                ? 'Waiting for a driver to accept…'
                : 'Driver details are only visible to the rider.'}
            </p>
          )}

          {livePos && (
            <p className="mt-3 border-t border-slate-200 pt-2.5 font-mono text-[11px] text-slate-600">
              Live: {livePos.lat.toFixed(5)}, {livePos.lng.toFixed(5)}
            </p>
          )}
        </div>

        {ride.off_route_alert && !deviation && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Route deviation detected. Safety Shield has been notified.
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            Shareable safety link
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Anyone with this link can watch the trip in read-only mode — no Blitzee login
            needed.
          </p>

          <button
            type="button"
            onClick={handleCopyLink}
            className={
              copyState === 'copied'
                ? 'mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700'
                : 'mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800'
            }
          >
            {copyState === 'copied' ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Share Live Trip Link
              </>
            )}
          </button>

          {copyState === 'manual' ? (
            <>
              <input
                readOnly
                value={shareUrl}
                onFocus={(event) => event.target.select()}
                aria-label="Live trip link"
                className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 outline-none focus:border-slate-900"
              />
              <p className="mt-1.5 text-center text-[11px] font-semibold text-amber-700">
                Copy this link manually — the clipboard is blocked in this browser.
              </p>
            </>
          ) : (
            <p
              role="status"
              className="mt-2 truncate text-center font-mono text-[11px] text-slate-400"
            >
              {copyState === 'copied'
                ? 'Link copied — share it with family or friends.'
                : shareUrl}
            </p>
          )}
        </div>

        <SplitFareCard
          totalFare={ride.total_fare}
          riders={splitRiders}
          onRidersChange={setSplitRiders}
          open={splitOpen}
          onToggle={(next) => setSplitChoice(next ? 'open' : 'closed')}
          isSharedRide={Boolean(ride.is_shared)}
        />

        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
          <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-red-700 uppercase">
            <Siren className="h-3.5 w-3.5" aria-hidden="true" />
            Emergency SOS
          </p>
          <p className="mt-1 text-sm font-semibold text-red-900">Ride not feeling right?</p>
          <p className="mt-0.5 text-xs leading-relaxed text-red-700">
            Call emergency services, or log an SOS against this ride so it reaches the
            Blitzee safety log.
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <a
              href="tel:112"
              className="flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-red-700"
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              Call 112
            </a>
            <button
              type="button"
              onClick={handleTriggerSos}
              disabled={sosBusy}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-red-300 bg-white px-3 py-2.5 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sosBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Alert Safety Shield
            </button>
          </div>

          {sosMessage && (
            <p
              role="status"
              className="mt-2 rounded-lg bg-white/70 px-2.5 py-2 text-[11px] font-semibold text-red-800"
            >
              {sosMessage}
            </p>
          )}
        </div>

        {isActiveRide && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
              Demo controls
            </p>
            <button
              type="button"
              onClick={handleSimulateDeviation}
              disabled={deviation}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Demo: Simulate Route Deviation
            </button>
            <p className="mt-1.5 text-center text-[10px] text-slate-400">
              Stage trigger for the safety-alert flow. No real alert is sent.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
