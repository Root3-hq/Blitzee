import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  KeyRound,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Play,
  ShieldAlert,
  Square,
  Users,
  XCircle,
} from 'lucide-react'
import Co2Badge from '../components/Co2Badge.jsx'
import DriverHistoryCard from '../components/DriverHistoryCard.jsx'
import LiveMap from '../components/LiveMap.jsx'
import RideChatBox from '../components/RideChatBox.jsx'
import {
  acceptRide,
  cancelRide,
  completeRide,
  describeApiError,
  getMyDriver,
  getRide,
  listDriverActiveRides,
  listOpenRides,
  raiseAlert,
  registerDriver,
  setOnline,
  startRide,
  updateLocation,
} from '../lib/api.js'
import { useAuth } from '../lib/auth.js'
import { co2SavedFromRide } from '../lib/co2.js'
import { getCurrentPosition, haversineKm } from '../lib/geo.js'
import { maskPhone } from '../lib/phone.js'
import { getRoute } from '../lib/routing.js'
import { DISPATCH_RADIUS_KM, SIMULATED_DRIVER_BASE } from '../lib/rideMatch.js'
import { supabase } from '../lib/supabase.js'

function getReliabilityBadgeClass(score) {
  if (score >= 95) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  }
  if (score >= 85) {
    return 'border-amber-200 bg-amber-50 text-amber-700'
  }
  return 'border-red-200 bg-red-50 text-red-700'
}

const EMPTY_DRIVER_FORM = { name: '', vehicleNumber: '', vehicleType: 'auto' }

export default function Driver() {
  const { user } = useAuth()
  const [driverTab, setDriverTab] = useState('active')
  const [me, setMe] = useState(null)
  const [loadingDriver, setLoadingDriver] = useState(true)
  const [driverForm, setDriverForm] = useState(EMPTY_DRIVER_FORM)
  const [registering, setRegistering] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [requestedRides, setRequestedRides] = useState([])
  const [activeRide, setActiveRide] = useState(null)
  const [routeCoords, setRouteCoords] = useState([])
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [isSimulating, setIsSimulating] = useState(false)
  const [loading, setLoading] = useState(true)
  const [actionBusy, setActionBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [driverPos, setDriverPos] = useState({
    lat: SIMULATED_DRIVER_BASE.lat,
    lng: SIMULATED_DRIVER_BASE.lng,
    source: 'simulated',
  })
  const [proximityPref, setProximityPref] = useState(null)
  const [locating, setLocating] = useState(false)

  const simIntervalRef = useRef(null)
  const simIndexRef = useRef(0)

  const selectedDriver = me

  function stopSimulation() {
    if (simIntervalRef.current) {
      clearInterval(simIntervalRef.current)
      simIntervalRef.current = null
    }
    setIsSimulating(false)
  }

  useEffect(() => {
    return () => {
      if (simIntervalRef.current) {
        clearInterval(simIntervalRef.current)
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    getCurrentPosition()
      .then((position) => {
        if (cancelled || !position) return
        setDriverPos({ lat: position.lat, lng: position.lng, source: 'gps' })
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [])

  async function loadDriver() {
    const row = await getMyDriver()
    setMe(row)
    setRequestedRides(row?.approved && row?.is_online ? await listOpenRides() : [])
    return row
  }

  useEffect(() => {
    let ignore = false

    getMyDriver()
      .then((row) => {
        if (ignore) return null
        setMe(row)
        return row?.approved && row?.is_online ? listOpenRides() : []
      })
      .then((rides) => {
        if (!ignore) setRequestedRides(rides)
      })
      .catch((error) => {
        if (!ignore) setErrorMsg(describeApiError(error))
      })
      .finally(() => {
        if (ignore) return
        setLoading(false)
        setLoadingDriver(false)
      })

    return () => {
      ignore = true
    }
  }, [])

  useEffect(() => {
    let ignore = false

    async function loadDriverActiveRide() {
      const rows = me?.id
        ? await listDriverActiveRides(me.id).catch(() => [])
        : []
      if (ignore) return

      setActiveRide(rows?.[0] ?? null)
      setPinInput('')
      setPinError('')
      setConfirmCancel(false)
      stopSimulation()
      simIndexRef.current = 0
    }

    loadDriverActiveRide()

    return () => {
      ignore = true
    }
  }, [me?.id])

  useEffect(() => {
    const activeId = activeRide?.id

    const channel = supabase
      .channel('driver-rides-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rides' },
        (payload) => {
          const updated = payload.new
          const old = payload.old

          if (payload.eventType === 'INSERT' && updated) {
            if (updated.status === 'requested') {
              setRequestedRides((prev) => {
                if (prev.some((r) => r.id === updated.id)) return prev
                return [updated, ...prev]
              })
            }
            return
          }

          if (payload.eventType === 'UPDATE' && updated) {
            setRequestedRides((prev) => {
              const without = prev.filter((r) => r.id !== updated.id)
              if (updated.status === 'requested') {
                return [updated, ...without]
              }
              return without
            })

            if (activeId && updated.id === activeId) {
              setActiveRide(updated)
              if (
                updated.status === 'completed' ||
                updated.status === 'cancelled'
              ) {
                stopSimulation()
              }
            }
            return
          }

          if (payload.eventType === 'DELETE' && old) {
            setRequestedRides((prev) => prev.filter((r) => r.id !== old.id))
            if (activeId && old.id === activeId) {
              setActiveRide(null)
              stopSimulation()
            }
          }
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeRide?.id])

  const activeRideId = activeRide?.id ?? null
  const activePickupLat = activeRide?.pickup_lat ?? null
  const activePickupLng = activeRide?.pickup_lng ?? null
  const activeDropLat = activeRide?.drop_lat ?? null
  const activeDropLng = activeRide?.drop_lng ?? null

  useEffect(() => {
    let ignore = false

    async function loadRoute() {
      if (
        !activeRideId ||
        activePickupLat === null ||
        activePickupLng === null ||
        activeDropLat === null ||
        activeDropLng === null
      ) {
        setRouteCoords([])
        return
      }

      const route = await getRoute(
        { lat: activePickupLat, lng: activePickupLng },
        { lat: activeDropLat, lng: activeDropLng },
      )

      if (!ignore) {
        setRouteCoords(route.coords)
      }
    }

    loadRoute()

    return () => {
      ignore = true
    }
  }, [
    activeRideId,
    activePickupLat,
    activePickupLng,
    activeDropLat,
    activeDropLng,
  ])

  async function handleAcceptRide(ride) {
    if (!me || actionBusy) return
    setActionBusy(true)
    setErrorMsg('')

    try {
      const accepted = await acceptRide(ride.id)
      setActiveRide(accepted)
      setDriverTab('active')
      setRequestedRides((prev) => prev.filter((r) => r.id !== ride.id))
      setPinInput('')
      setPinError('')
      setConfirmCancel(false)
      simIndexRef.current = 0
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setActionBusy(false)
  }

  async function handleVerifyPin(event) {
    event.preventDefault()
    if (!activeRide || actionBusy) return

    setPinError('')
    setActionBusy(true)

    try {
      const started = await startRide(activeRide.id, pinInput.trim())
      if (!started) {
        setPinError('Incorrect 4-digit PIN. Ask the rider to verify their PIN.')
      } else {
        setActiveRide(await getRide(activeRide.id))
      }
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setActionBusy(false)
  }

  async function handleCancelAfterAccept() {
    if (!activeRide || !me || actionBusy) return
    setActionBusy(true)
    setErrorMsg('')
    stopSimulation()

    try {
      await cancelRide(activeRide.id, 'Driver cancelled after accept')
      setActiveRide(await getRide(activeRide.id))
      setMe(await getMyDriver())
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setConfirmCancel(false)
    setActionBusy(false)
  }

  function handleToggleDriveSimulation() {
    if (!activeRide || activeRide.status !== 'in_progress') return

    if (isSimulating) {
      stopSimulation()
      return
    }

    if (!routeCoords || routeCoords.length === 0) {
      setErrorMsg('Route coordinates are still loading. Try again in a moment.')
      return
    }

    setErrorMsg('')
    setIsSimulating(true)

    const stepSize = Math.max(1, Math.floor(routeCoords.length / 24))
    const rideId = activeRide.id

    simIntervalRef.current = setInterval(async () => {
      const nextIndex = Math.min(
        routeCoords.length - 1,
        simIndexRef.current + stepSize,
      )
      simIndexRef.current = nextIndex
      const [lat, lng] = routeCoords[nextIndex]

      setActiveRide((prev) =>
        prev && prev.id === rideId
          ? { ...prev, driver_lat: lat, driver_lng: lng }
          : prev,
      )

      updateLocation(rideId, lat, lng).catch(() => stopSimulation())

      if (nextIndex >= routeCoords.length - 1) {
        stopSimulation()
      }
    }, 1200)
  }

  async function handleToggleOffRouteDemo() {
    if (!activeRide || activeRide.status !== 'in_progress' || actionBusy) return
    setActionBusy(true)
    setErrorMsg('')

    const currentlyOffRoute = Boolean(activeRide.off_route_alert)

    if (!currentlyOffRoute) {
      stopSimulation()
      const baseLat = activeRide.driver_lat ?? activeRide.pickup_lat
      const baseLng = activeRide.driver_lng ?? activeRide.pickup_lng
      const offLat = Number((baseLat + 0.008).toFixed(6))
      const offLng = Number((baseLng + 0.008).toFixed(6))

      try {
        await updateLocation(activeRide.id, offLat, offLng, true)
        await raiseAlert(
          activeRide.id,
          'off_route',
          offLat,
          offLng,
          'Route deviation detected: driver moved +0.008 deg off verified OSRM path.',
        )
        setActiveRide(await getRide(activeRide.id))
      } catch (error) {
        setErrorMsg(describeApiError(error))
      }
    } else {
      const safePoint =
        routeCoords[simIndexRef.current] ||
        [activeRide.pickup_lat, activeRide.pickup_lng]

      try {
        await updateLocation(activeRide.id, safePoint[0], safePoint[1], false)
        setActiveRide(await getRide(activeRide.id))
      } catch (error) {
        setErrorMsg(describeApiError(error))
      }
    }

    setActionBusy(false)
  }

  async function handlePushLiveLocation() {
    if (!activeRide || actionBusy) return
    setActionBusy(true)
    setErrorMsg('')

    const coords = await getCurrentPosition()
    if (!coords) {
      setErrorMsg(
        'Could not read your GPS position. Allow location access and try again.',
      )
      setActionBusy(false)
      return
    }

    try {
      await updateLocation(activeRide.id, coords.lat, coords.lng)
      setActiveRide(await getRide(activeRide.id))
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setActionBusy(false)
  }

  async function handleCompleteTrip() {
    if (!activeRide || !selectedDriver || actionBusy) return
    setActionBusy(true)
    setErrorMsg('')
    stopSimulation()

    try {
      await completeRide(activeRide.id)
      setActiveRide(await getRide(activeRide.id))
      setMe(await getMyDriver())
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setActionBusy(false)
  }

  async function handleRegister(event) {
    event.preventDefault()
    if (registering) return

    setRegistering(true)
    setErrorMsg('')

    try {
      await registerDriver(
        driverForm.name.trim(),
        driverForm.vehicleNumber.trim().toUpperCase(),
        driverForm.vehicleType,
      )
      setDriverForm(EMPTY_DRIVER_FORM)
      setMe(await getMyDriver())
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setRegistering(false)
  }

  async function handleToggleOnline() {
    if (!me || actionBusy) return
    setActionBusy(true)
    setErrorMsg('')

    try {
      await setOnline(!me.is_online)
      await loadDriver()
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setActionBusy(false)
  }

  async function handleRefreshApproval() {
    setRefreshing(true)
    setErrorMsg('')

    try {
      await loadDriver()
    } catch (error) {
      setErrorMsg(describeApiError(error))
    }

    setRefreshing(false)
  }

  async function handleUseMyLocation() {
    if (locating) return

    setLocating(true)
    const position = await getCurrentPosition()
    if (position) {
      setDriverPos({ lat: position.lat, lng: position.lng, source: 'gps' })
      setErrorMsg('')
    } else {
      setErrorMsg(
        'Could not read your GPS position. Dispatch keeps using the simulated base.',
      )
    }
    setLocating(false)
  }

  const errorBanner = errorMsg ? (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
      {errorMsg}
    </div>
  ) : null

  if (loadingDriver) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm font-medium text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your driver profile…
      </div>
    )
  }

  if (!me) {
    return (
      <section className="mx-auto flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Become a Blitzee driver</h1>
          <p className="mt-1 text-xs text-slate-500">
            Your vehicle is linked to {maskPhone(user?.phone) || 'this account'}. An
            admin approves the profile before rides reach you.
          </p>
        </div>

        <form onSubmit={handleRegister} className="flex flex-col gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Full name</span>
            <input
              type="text"
              required
              value={driverForm.name}
              onChange={(event) =>
                setDriverForm((prev) => ({ ...prev, name: event.target.value }))
              }
              placeholder="Name riders will see"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-900"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Vehicle number
            </span>
            <input
              type="text"
              required
              value={driverForm.vehicleNumber}
              onChange={(event) =>
                setDriverForm((prev) => ({
                  ...prev,
                  vehicleNumber: event.target.value,
                }))
              }
              placeholder="DL 1RT 4829"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm uppercase outline-none focus:border-slate-900"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Vehicle type</span>
            <select
              value={driverForm.vehicleType}
              onChange={(event) =>
                setDriverForm((prev) => ({ ...prev, vehicleType: event.target.value }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:border-slate-900"
            >
              <option value="ev_auto">EV Auto (eco)</option>
              <option value="ev_cab">EV Cab (eco)</option>
              <option value="bike">Bike</option>
              <option value="auto">Auto</option>
              <option value="cab">Cab</option>
            </select>
          </label>

          <button
            type="submit"
            disabled={registering}
            className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {registering ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Register as a driver
          </button>
        </form>

        {errorBanner}
      </section>
    )
  }

  if (!me.approved) {
    return (
      <section className="mx-auto flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <div>
          <h1 className="text-xl font-bold text-amber-900">Waiting for approval</h1>
          <p className="mt-1 text-sm text-amber-900">
            {me.name} · {me.vehicle_number} ({me.vehicle_type}) is registered. An admin
            has to approve it before you can accept rides.
          </p>
        </div>

        <div className="rounded-xl border border-amber-300 bg-white p-3">
          <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            Run once in the Supabase SQL editor
          </p>
          <pre className="mt-1 overflow-x-auto font-mono text-[11px] text-slate-800">
            {'update drivers set approved = true where user_id = auth.uid();'}
          </pre>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={handleRefreshApproval}
          className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Check again
        </button>

        {errorBanner}
      </section>
    )
  }

  const mapPickup = activeRide
    ? {
        lat: activeRide.pickup_lat,
        lng: activeRide.pickup_lng,
        name: activeRide.pickup_name,
      }
    : requestedRides[0]
      ? {
          lat: requestedRides[0].pickup_lat,
          lng: requestedRides[0].pickup_lng,
          name: requestedRides[0].pickup_name,
        }
      : null

  const mapDrop = activeRide
    ? {
        lat: activeRide.drop_lat,
        lng: activeRide.drop_lng,
        name: activeRide.drop_name,
      }
    : requestedRides[0]
      ? {
          lat: requestedRides[0].drop_lat,
          lng: requestedRides[0].drop_lng,
          name: requestedRides[0].drop_name,
        }
      : null

  const mapDriverPos =
    activeRide?.driver_lat != null && activeRide?.driver_lng != null
      ? { lat: activeRide.driver_lat, lng: activeRide.driver_lng }
      : null

  const positionSource = driverPos?.source ?? 'simulated'
  const proximityOnly = proximityPref ?? positionSource !== 'simulated'
  const dispatchRides = requestedRides.map((ride) => {
    const km = haversineKm(driverPos, { lat: ride.pickup_lat, lng: ride.pickup_lng })
    return { ride, km, inRadius: km <= DISPATCH_RADIUS_KM }
  })
  const visibleRides = proximityOnly
    ? dispatchRides.filter((entry) => entry.inRadius)
    : dispatchRides

  const hasActiveRide =
    activeRide?.status === 'accepted' || activeRide?.status === 'in_progress'

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center">
        <div>
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Driver Partner Console
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-slate-900">
            Zero-Cancellation Driver Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {me?.name} · signed in as {maskPhone(user?.phone) || 'this account'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={actionBusy}
            onClick={handleToggleOnline}
            aria-pressed={Boolean(me?.is_online)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
              me?.is_online
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            {me?.is_online ? 'Online — taking rides' : 'Go online'}
          </button>

          {selectedDriver && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                <Car className="h-3.5 w-3.5 text-slate-500" />
                {selectedDriver.vehicle_number}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${getReliabilityBadgeClass(
                  selectedDriver.reliability_score,
                )}`}
              >
                Reliability: {selectedDriver.reliability_score}%
              </span>
              <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
                Cancels: {selectedDriver.cancellations}
              </span>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <div className="flex flex-col gap-4">
          <div className="flex gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setDriverTab('active')}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                driverTab === 'active'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {hasActiveRide && (
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              )}
              Active Rides
            </button>
            <button
              type="button"
              onClick={() => setDriverTab('history')}
              className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
                driverTab === 'history'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ride History
            </button>
          </div>

          {driverTab === 'history' ? (
            <DriverHistoryCard driverId={me.id} />
          ) : activeRide ? (
            <>
              <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                    Active Ride
                  </span>
                  <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white uppercase">
                    {activeRide.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
                  <p className="font-semibold text-slate-900">
                    Rider: {activeRide.rider_name}
                  </p>
                  <div className="mt-2 space-y-1.5 text-xs text-slate-700">
                    <p className="flex items-start gap-2">
                      <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                      <span>
                        <strong>Pickup:</strong> {activeRide.pickup_name}
                      </span>
                    </p>
                    <p className="flex items-start gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-red-500" />
                      <span>
                        <strong>Drop:</strong> {activeRide.drop_name}
                      </span>
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs font-semibold">
                    <span className="text-slate-600">
                      {activeRide.distance_km} km •{' '}
                      {activeRide.vehicle_type.toUpperCase()}
                    </span>
                    <span className="text-base font-bold text-emerald-700">
                      Guaranteed ₹{activeRide.total_fare}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <Co2Badge saved={co2SavedFromRide(activeRide)} />
                    <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                      {activeRide.is_shared ? 'Shared trip' : 'Solo trip'}
                    </span>
                  </div>
                </div>

                {activeRide.status === 'accepted' && (
                  <div className="flex flex-col gap-3">
                    <form onSubmit={handleVerifyPin} className="space-y-2.5">
                      <label
                        htmlFor="ride-pin"
                        className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                        Enter Rider's 4-Digit Start PIN
                      </label>
                      <input
                        id="ride-pin"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                        placeholder="e.g. 4829"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.35em] text-slate-900 outline-none focus:border-slate-900"
                      />
                      {pinError && (
                        <p className="text-xs font-semibold text-red-600">
                          {pinError}
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={actionBusy || pinInput.trim().length < 4}
                        className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Verify PIN & Start Trip
                      </button>
                    </form>

                    <div className="border-t border-slate-200 pt-3">
                      {!confirmCancel ? (
                        <button
                          type="button"
                          onClick={() => setConfirmCancel(true)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          <XCircle className="h-4 w-4" />
                          Cancel After Accept
                        </button>
                      ) : (
                        <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900">
                          <p className="font-semibold">
                            Warning: Cancelling after accepting drops your
                            Reliability Score by 5%.
                          </p>
                          <div className="mt-2.5 flex gap-2">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={handleCancelAfterAccept}
                              className="flex-1 rounded-lg bg-red-600 px-3 py-2 font-semibold text-white hover:bg-red-700"
                            >
                              Confirm Cancel (-5%)
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancel(false)}
                              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Keep Ride
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeRide.status === 'in_progress' && (
                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={handleToggleDriveSimulation}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition ${
                        isSimulating
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      {isSimulating ? (
                        <>
                          <Square className="h-4 w-4" />
                          Pause Driving Simulation
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" />
                          Simulate Driving Along Route
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handlePushLiveLocation}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      <LocateFixed className="h-4 w-4" />
                      Update my live location
                    </button>

                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-amber-900 uppercase">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Judge Demo Control
                      </p>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleToggleOffRouteDemo}
                        className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                          activeRide.off_route_alert
                            ? 'bg-slate-900 text-white hover:bg-slate-800'
                            : 'bg-red-600 text-white hover:bg-red-700'
                        }`}
                      >
                        <AlertTriangle className="h-4 w-4" />
                        {activeRide.off_route_alert
                          ? 'Demo: Return to Verified Route'
                          : 'Demo: Simulate Off-Route Detour'}
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleCompleteTrip}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Complete Trip
                    </button>
                  </div>
                )}

                {(activeRide.status === 'completed' ||
                  activeRide.status === 'cancelled') && (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
                    <p className="font-semibold text-slate-900">
                      {activeRide.status === 'completed'
                        ? `Trip completed! ₹${activeRide.total_fare} credited.`
                        : activeRide.cancel_reason || 'Ride cancelled.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRide(null)
                        setRouteCoords([])
                        simIndexRef.current = 0
                      }}
                      className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Return to Incoming Ride Queue
                    </button>
                  </div>
                )}
              </div>

              {hasActiveRide && (
                <RideChatBox
                  rideId={activeRide.id}
                  role="driver"
                  senderName={me?.name || 'Driver'}
                  myPhone={user?.phone}
                  otherPartyLabel="Rider"
                />
              )}
            </>
          ) : (
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">
                  Live Incoming Rides
                </h2>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  {visibleRides.length} within {DISPATCH_RADIUS_KM.toFixed(1)} km
                </span>
              </div>

              <p className="text-xs text-slate-500">
                Anti-Cancellation Transparency: exact drop location and
                guaranteed payout are locked before you accept.
              </p>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                      <LocateFixed className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      {DISPATCH_RADIUS_KM.toFixed(1)} km dispatch radius
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                      {driverPos.lat.toFixed(4)}, {driverPos.lng.toFixed(4)} ·{' '}
                      {positionSource === 'gps' ? 'your GPS' : SIMULATED_DRIVER_BASE.label}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={proximityOnly}
                    aria-label="Only show rides within 1.5 km"
                    onClick={() => setProximityPref(!proximityOnly)}
                    className={
                      proximityOnly
                        ? 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-emerald-600 transition'
                        : 'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300 transition'
                    }
                  >
                    <span
                      className={
                        proximityOnly
                          ? 'inline-block h-4 w-4 translate-x-6 rounded-full bg-white shadow transition'
                          : 'inline-block h-4 w-4 translate-x-1 rounded-full bg-white shadow transition'
                      }
                    />
                  </button>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className={
                      proximityOnly
                        ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800'
                        : 'rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600'
                    }
                  >
                    {proximityOnly ? 'Nearby pickups only' : 'All pickups'}
                  </span>
                  <button
                    type="button"
                    onClick={handleUseMyLocation}
                    disabled={locating}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    {locating ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <LocateFixed className="h-3 w-3" aria-hidden="true" />
                    )}
                    Use my location
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                  Loading driver queue...
                </div>
              ) : visibleRides.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-500">
                  <p className="font-semibold text-slate-700">
                    No pickups within {DISPATCH_RADIUS_KM.toFixed(1)} km
                  </p>
                  <p className="mt-1 text-xs">
                    {requestedRides.length} request{requestedRides.length === 1 ? '' : 's'} waiting
                    further away.
                  </p>
                  <button
                    type="button"
                    onClick={() => setProximityPref(false)}
                    className="mt-3 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    Show all {requestedRides.length} requests
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {visibleRides.map(({ ride, km, inRadius }) => (
                    <div
                      key={ride.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-semibold text-slate-500">
                            Rider: {ride.rider_name}
                          </span>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white uppercase">
                              {ride.vehicle_type}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                ride.is_shared
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {ride.is_shared && <Users className="h-3 w-3" />}
                              {ride.is_shared ? 'Ride-Split' : 'Solo'}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              <Navigation className="h-3 w-3" />
                              {ride.distance_km} km trip
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                inRadius
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              <LocateFixed className="h-3 w-3" />
                              {km.toFixed(1)} km away
                            </span>
                            <Co2Badge
                              km={ride.distance_km}
                              vehicleType={ride.vehicle_type}
                              riders={ride.is_shared ? 2 : 1}
                            />
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="block text-[10px] font-bold tracking-wide text-emerald-700 uppercase">
                            Guaranteed
                          </span>
                          <span className="text-xl font-black text-emerald-700">
                            ₹{ride.total_fare}
                          </span>
                          {ride.tip_amount > 0 && (
                            <span className="block text-[11px] font-medium text-amber-700">
                              incl. ₹{ride.tip_amount} tip
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-700">
                        <p className="flex items-start gap-2">
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                          <span>
                            <strong>Pickup:</strong> {ride.pickup_name}
                          </span>
                        </p>
                        <p className="flex items-start gap-2">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                          <span>
                            <strong>Exact Drop:</strong> {ride.drop_name}
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={actionBusy || !selectedDriver}
                        onClick={() => handleAcceptRide(ride)}
                        className="mt-3.5 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Accept Ride (₹{ride.total_fare})
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <LiveMap
          pickup={mapPickup}
          drop={mapDrop}
          driverPos={mapDriverPos}
          routeCoords={routeCoords}
          isOffRoute={Boolean(activeRide?.off_route_alert)}
        />
      </div>
    </section>
  )
}