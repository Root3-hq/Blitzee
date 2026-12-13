import { useEffect, useId, useMemo, useState } from 'react'
import {
  BadgeCheck,
  Bike,
  Car,
  CarTaxiFront,
  CheckCircle2,
  KeyRound,
  Leaf,
  Loader2,
  Lock,
  MapPin,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react'
import Co2Badge from '../components/Co2Badge.jsx'
import FareCard from '../components/FareCard.jsx'
import LiveMap from '../components/LiveMap.jsx'
import LocationSearch from '../components/LocationSearch.jsx'
import RideChatBox from '../components/RideChatBox.jsx'
import RideHistoryCard from '../components/RideHistoryCard.jsx'
import SafetyShield from '../components/SafetyShield.jsx'
import SharedRideCard from '../components/SharedRideCard.jsx'
import WomenSafetyCard from '../components/WomenSafetyCard.jsx'
import {
  bookRide,
  cancelRide,
  describeApiError,
  getPin,
  getProfile,
  getRide,
  listRiderActiveRides,
  updateProfile,
} from '../lib/api.js'
import { useAuth } from '../lib/auth.js'
import { co2SavedFromRide } from '../lib/co2.js'
import { getRoute } from '../lib/routing.js'
import { supabase } from '../lib/supabase.js'

const EARTH_RADIUS_KM = 6371
const DEFAULT_RIDER_NAME = 'Aryan'

const VEHICLE_META = {
  ev_auto: { label: 'EV Auto', Icon: CarTaxiFront },
  ev_cab: { label: 'EV Cab', Icon: Car },
  bike: { label: 'Bike', Icon: Bike },
  auto: { label: 'Auto', Icon: CarTaxiFront },
  cab: { label: 'Cab', Icon: Car },
}

const STATUS_LABELS = {
  requested: 'Searching for a driver',
  accepted: 'Driver assigned',
  in_progress: 'Trip live',
  completed: 'Trip completed',
  cancelled: 'Ride cancelled',
}

const STATUS_CHIP_STYLES = {
  requested: 'bg-amber-100 text-amber-800',
  accepted: 'bg-blue-100 text-blue-800',
  in_progress: 'bg-emerald-100 text-emerald-800',
  completed: 'bg-slate-900 text-white',
  cancelled: 'bg-red-100 text-red-700',
}

const rupee = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

function formatRupees(amount) {
  return `₹${rupee.format(Math.round(Number(amount) || 0))}`
}

function haversineKm(from, to) {
  if (!from || !to) return 0
  const toRadians = (degrees) => (degrees * Math.PI) / 180
  const dLat = toRadians(to.lat - from.lat)
  const dLng = toRadians(to.lng - from.lng)
  const lat1 = toRadians(from.lat)
  const lat2 = toRadians(to.lat)
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a))
}

function routeKeyFor(pickup, drop) {
  if (!pickup || !drop) return ''
  return `${pickup.lat},${pickup.lng}->${drop.lat},${drop.lng}`
}

function readDriverFields(row) {
  if (!row) return null
  return {
    name: row.name ?? row.full_name ?? row.driver_name ?? 'Assigned driver',
    vehicleNumber:
      row.vehicle_number ?? row.vehicle_no ?? row.vehicle_plate ?? row.vehicle_model ?? null,
    reliabilityScore: row.reliability_score ?? row.reliability ?? row.rating ?? null,
  }
}

export default function Rider() {
  const { user } = useAuth()
  const [rideTab, setRideTab] = useState('active')
  const [riderName, setRiderName] = useState(DEFAULT_RIDER_NAME)
  const [profileName, setProfileName] = useState('')
  const [pickup, setPickup] = useState(null)
  const [drop, setDrop] = useState(null)

  const [vehicleType, setVehicleType] = useState('ev_auto')
  const [isShared, setIsShared] = useState(false)
  // Women's Safe-Split Shield: the She-Pool switches on with Ride-Split.
  const [womenOnlyPool, setWomenOnlyPool] = useState(false)
  const [tipAmount, setTipAmount] = useState(0)
  const [fare, setFare] = useState({ baseFare: 0, discount: 0, tipAmount: 0, totalFare: 0 })

  const [routeState, setRouteState] = useState({ key: '', coords: [], distanceKm: null })

  const [activeRide, setActiveRide] = useState(null)
  const [pin, setPin] = useState('')
  const [driverRecord, setDriverRecord] = useState({ id: null, row: null })
  const [booking, setBooking] = useState(false)
  const [canceling, setCanceling] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const riderNameId = useId()

  const routeKey = routeKeyFor(pickup, drop)
  const straightLineKm = useMemo(() => haversineKm(pickup, drop), [pickup, drop])

  const routeReady = Boolean(routeKey) && routeState.key === routeKey
  const routeCoords = routeReady ? routeState.coords : []
  const routeKm = routeReady ? routeState.distanceKm : null
  const distanceKm = routeKm ?? straightLineKm
  const routeLoading = Boolean(routeKey) && !routeReady
  const usingStraightLine = routeReady && routeKm == null

  const activeRideId = activeRide?.id ?? null
  const driverId = activeRide?.driver_id ?? null
  const driverInfo = driverRecord.id === driverId ? readDriverFields(driverRecord.row) : null
  const vehicle = VEHICLE_META[vehicleType] ?? VEHICLE_META.auto

  // Restore any ongoing active ride on page load
  useEffect(() => {
    if (!user?.id) return undefined
    let cancelled = false

    listRiderActiveRides()
      .then((rows) => {
        if (cancelled) return
        const current = rows?.[0] ?? null
        if (!current) return
        setActiveRide(current)
        if (current.pickup_lat != null && current.pickup_lng != null) {
          setPickup({
            lat: current.pickup_lat,
            lng: current.pickup_lng,
            name: current.pickup_name,
          })
        }
        if (current.drop_lat != null && current.drop_lng != null) {
          setDrop({
            lat: current.drop_lat,
            lng: current.drop_lng,
            name: current.drop_name,
          })
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [user?.id])

  // 1. Road route + distance whenever both pins are chosen.
  useEffect(() => {
    if (!pickup || !drop) return undefined

    let cancelled = false
    const key = routeKeyFor(pickup, drop)

    async function loadRoute() {
      try {
        const result = await getRoute(pickup, drop)
        if (cancelled) return
        const coords = Array.isArray(result?.coords) ? result.coords : []
        const km = Number(result?.distanceKm)
        setRouteState({
          key,
          coords,
          distanceKm: Number.isFinite(km) && km > 0 ? km : null,
        })
      } catch {
        if (cancelled) return
        setRouteState({ key, coords: [], distanceKm: null })
      }
    }

    loadRoute()
    return () => {
      cancelled = true
    }
  }, [pickup, drop])

  // The name the database keeps for this phone number, used as the default.
  useEffect(() => {
    if (!user?.id) return undefined

    let cancelled = false
    getProfile()
      .then((profile) => {
        if (cancelled) return
        setProfileName(profile.full_name ?? '')
        setRiderName((current) =>
          current === DEFAULT_RIDER_NAME ? profile.full_name || current : current,
        )
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [user?.id])

  // The start PIN lives in ride_pins, readable only by the rider of the ride.
  useEffect(() => {
    if (!activeRideId || activeRide?.status !== 'accepted') return undefined

    let cancelled = false
    getPin(activeRideId)
      .then((value) => {
        if (!cancelled) setPin(value)
      })
      .catch(() => {
        if (!cancelled) setPin('')
      })

    return () => {
      cancelled = true
    }
  }, [activeRideId, activeRide?.status])

  // 2. Live ride updates straight from Supabase Realtime — no refresh needed.
  useEffect(() => {
    if (!activeRideId) return undefined

    const channel = supabase
      .channel(`ride-${activeRideId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'rides',
          filter: `id=eq.${activeRideId}`,
        },
        (payload) => {
          const next = payload?.new
          if (!next) return
          setActiveRide((current) =>
            current && String(current.id) === String(next.id)
              ? { ...current, ...next }
              : current,
          )
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeRideId])

  // 3. Once a driver accepts, load that driver's public profile row.
  useEffect(() => {
    if (!driverId) return undefined

    let cancelled = false

    async function loadDriver() {
      const { data, error } = await supabase
        .from('drivers')
        .select('*')
        .eq('id', driverId)
        .maybeSingle()
      if (cancelled) return
      setDriverRecord({ id: driverId, row: error ? null : data })
    }

    loadDriver()
    return () => {
      cancelled = true
    }
  }, [driverId])

  async function handleBookRide(from = pickup, to = drop) {
    if (!from || !to || booking) return

    setBooking(true)
    setErrorMessage('')

    try {
      const trimmed = riderName.trim()
      if (trimmed && trimmed !== profileName) {
        await updateProfile(user.id, { full_name: trimmed })
        setProfileName(trimmed)
      }

      const created = await bookRide({
        pickup: from,
        drop: to,
        distanceKm: Number(distanceKm.toFixed(1)),
        vehicleType,
        isShared,
        tip: tipAmount,
      })

      setDriverRecord({ id: null, row: null })
      setActiveRide(created)
      setRideTab('active')
    } catch (error) {
      setErrorMessage(describeApiError(error))
    } finally {
      setBooking(false)
    }
  }

  async function handleCancelRide() {
    if (!activeRideId || canceling) return

    setCanceling(true)
    setErrorMessage('')

    const cancelReason = 'Cancelled by rider before a driver accepted'
    try {
      await cancelRide(activeRideId, cancelReason)
      setActiveRide(await getRide(activeRideId))
    } catch (error) {
      const latest = await getRide(activeRideId).catch(() => null)
      if (latest && (latest.rider_id ?? latest.user_id) !== user?.id) {
        setActiveRide(null)
        return
      }
      if (latest && latest.status !== activeRide?.status) {
        setActiveRide(latest)
      }
      setErrorMessage(describeApiError(error))
    } finally {
      setCanceling(false)
    }
  }

  function handleRebook() {
    setErrorMessage('')
    handleBookRide(pickup, drop)
  }

  // Ride-Split turns the She-Pool on by default, per the Safe-Split Shield.
  function handleSharedChange(next) {
    setIsShared(next)
    if (next) setWomenOnlyPool(true)
  }

  function toggleWomenOnlyPool() {
    setWomenOnlyPool((current) => !current)
  }

  // Live guardian link for the active trip: /track/:rideId, copied to share.
  async function handleShareGuardianLink(url) {
    try {
      if (!navigator.clipboard?.writeText) return false
      await navigator.clipboard.writeText(url)
      return true
    } catch {
      return false
    }
  }

  function startNewBooking() {
    setActiveRide(null)
    setDriverRecord({ id: null, row: null })
    setErrorMessage('')
    setRideTab('active')
  }

  const rideVehicle = activeRide ? VEHICLE_META[activeRide.vehicle_type] ?? vehicle : vehicle
  const RideVehicleIcon = rideVehicle.Icon
  const rideStatus = activeRide?.status ?? ''
  const hasOngoingRide =
    rideStatus === 'requested' || rideStatus === 'accepted' || rideStatus === 'in_progress'
  const canBook = Boolean(pickup && drop) && !booking

  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <div className="flex gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setRideTab('active')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
              rideTab === 'active'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {hasOngoingRide && (
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            )}
            Active Rides
          </button>
          <button
            type="button"
            onClick={() => setRideTab('history')}
            className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
              rideTab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ride History
          </button>
        </div>

        {rideTab === 'history' ? (
          <RideHistoryCard />
        ) : activeRide ? (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Ride status
                  </p>
                  <h1 className="mt-0.5 truncate text-xl font-bold tracking-tight text-slate-900">
                    {STATUS_LABELS[rideStatus] ?? 'Ride in progress'}
                  </h1>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
                    STATUS_CHIP_STYLES[rideStatus] ?? 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {(rideStatus === 'completed' || rideStatus === 'cancelled') && (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  )}
                  {rideStatus === 'in_progress' && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  )}
                  {rideStatus.replace('_', ' ') || 'live'}
                </span>
              </div>

              <div className="mt-4 flex flex-col gap-1.5">
                <div className="flex items-start gap-2">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Pickup
                    </p>
                    <p className="truncate text-sm font-medium text-slate-900">
                      {activeRide.pickup_name}
                    </p>
                  </div>
                </div>
                <div className="ml-[3px] h-4 w-px border-l border-dashed border-slate-300" aria-hidden="true" />
                <div className="flex items-start gap-2">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Drop-off
                    </p>
                    <p className="truncate text-sm font-medium text-slate-900">
                      {activeRide.drop_name}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                  <RideVehicleIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {rideVehicle.label}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                  {Number(activeRide.distance_km ?? 0).toFixed(1)} km
                </span>
                {activeRide.is_shared && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    Ride-split
                  </span>
                )}
                <Co2Badge saved={co2SavedFromRide(activeRide)} size="md" />
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {formatRupees(activeRide.total_fare)} locked
                </span>
              </div>
            </div>

            {rideStatus === 'requested' && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Searching for nearby drivers
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  We are matching your locked fare with verified {rideVehicle.label.toLowerCase()}{' '}
                  partners. This updates by itself — no need to refresh.
                </p>
                <button
                  type="button"
                  onClick={handleCancelRide}
                  disabled={canceling}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {canceling ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                  )}
                  {canceling ? 'Cancelling…' : 'Cancel Ride'}
                </button>
              </div>
            )}

            {(rideStatus === 'accepted' || rideStatus === 'in_progress') && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Your driver
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-900 text-base font-bold text-white">
                    {driverInfo?.name?.trim()?.charAt(0)?.toUpperCase() ?? 'D'}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {driverInfo?.name ?? 'Driver details loading…'}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {driverInfo?.vehicleNumber
                        ? `Vehicle ${driverInfo.vehicleNumber}`
                        : 'Vehicle number confirmed on call'}
                    </p>
                  </div>
                  <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Reliability {driverInfo?.reliabilityScore ?? '—'}
                  </span>
                </div>
              </div>
            )}

            {rideStatus === 'accepted' && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm">
                <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-700">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Ride Start PIN
                </p>
                <p className="mt-2 text-center font-mono text-4xl font-black tracking-[0.3em] text-slate-900">
                  {pin}
                </p>
                <p className="mt-2 text-center text-xs font-medium text-amber-800">
                  Share this PIN only when you board
                </p>
              </div>
            )}

            {rideStatus === 'in_progress' && (
              <>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm">
                  <span className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                    <span className="relative flex h-2 w-2" aria-hidden="true">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                    </span>
                    Trip live
                  </span>
                  <p className="mt-2 text-sm font-semibold text-emerald-900">
                    On the way to {activeRide.drop_name}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-emerald-800">
                    Your fare stays exactly as booked — {formatRupees(activeRide.total_fare)}.
                  </p>
                </div>
                <SafetyShield ride={activeRide} />
              </>
            )}

            {rideStatus === 'completed' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Receipt className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    Fare receipt
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Price Locked
                  </span>
                </div>

                <dl className="mt-3 flex flex-col gap-1.5 text-xs text-slate-600">
                  <div className="flex items-center justify-between gap-3">
                    <dt>Base fare</dt>
                    <dd className="font-semibold text-slate-900">
                      {formatRupees(activeRide.base_fare)}
                    </dd>
                  </div>
                  {Number(activeRide.tip_amount) > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <dt>Speed-up tip</dt>
                      <dd className="font-semibold text-slate-900">
                        {formatRupees(activeRide.tip_amount)}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-1">
                      <Leaf className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                      CO₂ saved
                    </dt>
                    <dd className="font-semibold text-emerald-700">
                      {co2SavedFromRide(activeRide).toFixed(2)} kg
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex items-end justify-between gap-3 border-t border-slate-200 pt-3">
                  <span className="text-xs font-medium text-slate-500">Price locked amount</span>
                  <span className="text-xl font-bold tracking-tight text-slate-900">
                    {formatRupees(activeRide.total_fare)}
                  </span>
                </div>

                <p className="mt-2 text-[11px] text-slate-500">
                  {rideVehicle.label} · {Number(activeRide.distance_km ?? 0).toFixed(1)} km
                </p>

                <button
                  type="button"
                  onClick={startNewBooking}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Book Another Ride
                </button>
              </div>
            )}

            {rideStatus === 'cancelled' && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-5 shadow-sm">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-red-800">
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Ride cancelled
                </p>
                <p className="mt-1 text-xs leading-relaxed text-red-700">
                  {activeRide.cancel_reason || 'No reason was recorded for this cancellation.'}
                </p>
                <button
                  type="button"
                  onClick={handleRebook}
                  disabled={booking}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {booking ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  )}
                  {booking ? 'Re-booking…' : 'Re-book this ride'}
                </button>
              </div>
            )}

            <WomenSafetyCard
              isShared={Boolean(activeRide.is_shared)}
              womenOnlyPool={womenOnlyPool}
              onToggleWomenOnlyPool={toggleWomenOnlyPool}
              rideId={activeRide.id}
              onShareGuardianLink={handleShareGuardianLink}
            />

            {errorMessage && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {errorMessage}
              </p>
            )}
          </>

        ) : (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Book a ride</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Price locked
                </span>
              </div>

              <label
                htmlFor={riderNameId}
                className="mt-4 block text-sm font-medium text-slate-700"
              >
                Rider name
              </label>
              <input
                id={riderNameId}
                type="text"
                value={riderName}
                placeholder={DEFAULT_RIDER_NAME}
                onChange={(event) => setRiderName(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
              />

              <div className="mt-4 flex flex-col gap-4">
                <LocationSearch label="Pickup" value={pickup} onSelect={setPickup} />
                <LocationSearch
                  label="Drop-off"
                  placeholder="Where to?"
                  value={drop}
                  onSelect={setDrop}
                />
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    Trip distance
                  </span>
                  {routeLoading ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      Routing…
                    </span>
                  ) : (
                    <span className="text-sm font-bold text-slate-900">
                      {distanceKm.toFixed(1)} km
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {usingStraightLine
                    ? 'Straight-line estimate — road routing is unavailable right now.'
                    : 'Road distance from the routing service.'}
                </p>
              </div>
            </div>

            <FareCard
              distanceKm={distanceKm}
              vehicleType={vehicleType}
              setVehicleType={setVehicleType}
              isShared={isShared}
              setIsShared={handleSharedChange}
              tipAmount={tipAmount}
              setTipAmount={setTipAmount}
              onFareChange={setFare}
            />

            <SharedRideCard
              pickup={pickup}
              drop={drop}
              distanceKm={distanceKm}
              vehicleType={vehicleType}
              isShared={isShared}
              womenOnlyPool={womenOnlyPool}
              onToggleShared={handleSharedChange}
              tipAmount={tipAmount}
            />

            <WomenSafetyCard
              isShared={isShared}
              womenOnlyPool={womenOnlyPool}
              onToggleWomenOnlyPool={toggleWomenOnlyPool}
            />
            <div>

              <button
                type="button"
                onClick={() => handleBookRide()}
                disabled={!canBook}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {booking ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Lock className="h-4 w-4" aria-hidden="true" />
                )}
                {booking ? 'Booking your ride…' : 'Book Locked-Fare Ride'}
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500">
                {pickup && drop
                  ? `${formatRupees(fare.totalFare)} · ${vehicle.label} · fare locked before a driver accepts`
                  : 'Pick a pickup and a drop-off to lock your fare.'}
              </p>
              {errorMessage && (
                <p
                  role="alert"
                  className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                >
                  {errorMessage}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col gap-4">
        {Boolean(activeRide?.off_route_alert) && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Off-route alert: your driver has deviated from the locked route. Track the trip live
              on the map below.
            </span>
          </div>
        )}

        <LiveMap
          pickup={pickup}
          drop={drop}
          driverPos={
            activeRide?.driver_lat
              ? { lat: activeRide.driver_lat, lng: activeRide.driver_lng }
              : null
          }
          routeCoords={routeCoords}
          isOffRoute={Boolean(activeRide?.off_route_alert)}
        />
      </div>
    </section>
  )
}