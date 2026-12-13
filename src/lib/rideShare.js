/**
 * Data helpers for the public live-tracking page (/track/:rideId).
 *
 * A shared trip link has to render for someone who is not signed in, but the
 * `rides` policy in supabase/backend.sql only lets the rider, the assigned
 * driver or an online driver read a row. So the page tries Supabase first and
 * falls back, in order, to the snapshot this browser saved last, the details
 * carried by the link itself, then a demo trip — the dashboard is never blank.
 */
import { describeApiError, getRide } from './api.js'

const SNAPSHOT_PREFIX = 'blitzee:ride:'

/** One line the page can show when the data is not coming from Supabase. */
export const RIDE_SOURCE_NOTES = {
  snapshot:
    'Supabase cannot return this ride for this session, so this is the last snapshot saved on this device.',
  link: 'Showing the trip details carried by this link.',
  demo: 'Supabase cannot return this ride, so this is a demo trip. Open the live link from the rider app to see real data.',
}

function snapshotKey(rideId) {
  return `${SNAPSHOT_PREFIX}${rideId}`
}

/** Keeps the last known copy of a ride so a public link still renders later. */
export function cacheRideSnapshot(ride) {
  if (!ride?.id) return
  try {
    window.localStorage.setItem(snapshotKey(ride.id), JSON.stringify(ride))
  } catch {
    // Private browsing with storage disabled: the fallback simply is not saved.
  }
}

export function readRideSnapshot(rideId) {
  try {
    const raw = window.localStorage.getItem(snapshotKey(rideId))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** The exact link the "Share Live Trip Link" button copies. */
export function liveTrackUrl(rideId) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  return `${origin}/track/${rideId}`
}

const DEMO_RIDE = {
  rider_name: 'Aryan',
  pickup_name: 'Indiranagar Metro Station',
  pickup_lat: 12.9719,
  pickup_lng: 77.6412,
  drop_name: 'Kempegowda International Airport',
  drop_lat: 13.1986,
  drop_lng: 77.7066,
  vehicle_type: 'cab',
  is_shared: true,
  distance_km: 34.2,
  base_fare: 612,
  tip_amount: 0,
  total_fare: 648,
  status: 'in_progress',
  driver_name: 'Ravi Kumar',
  vehicle_number: 'KA 01 AB 4829',
  driver_lat: 12.9931,
  driver_lng: 77.6602,
}

function buildDemoRide(rideId) {
  return { id: rideId, ...DEMO_RIDE }
}

/**
 * A rider can append trip details to the shared link (?from=…&to=…&status=…)
 * so it still renders when the database refuses the anonymous read.
 */
function readRideFromParams(rideId, params) {
  if (!params) return null

  const text = (key) => (params.get(key) ?? '').trim()
  const num = (key) => {
    const value = Number(params.get(key))
    return params.get(key) !== null && Number.isFinite(value) ? value : null
  }

  const pickupName = text('from')
  const dropName = text('to')
  if (!pickupName && !dropName) return null

  return {
    id: rideId,
    pickup_name: pickupName || 'Pickup',
    pickup_lat: num('fromLat'),
    pickup_lng: num('fromLng'),
    drop_name: dropName || 'Drop-off',
    drop_lat: num('toLat'),
    drop_lng: num('toLng'),
    status: text('status') || 'in_progress',
    vehicle_type: text('vehicle') || 'auto',
    is_shared: ['1', 'true', 'yes'].includes(text('shared').toLowerCase()),
    distance_km: num('km') ?? 0,
    total_fare: num('fare') ?? 0,
    driver_name: text('driver') || '',
    vehicle_number: text('plate') || '',
    driver_lat: num('driverLat'),
    driver_lng: num('driverLng'),
  }
}

/**
 * Resolves the ride for the dashboard. Never throws: the caller always gets a
 * ride plus the source it came from, and `note` explains a fallback.
 */
export async function loadTrackedRide(rideId, params) {
  const snapshot = readRideSnapshot(rideId)

  try {
    const ride = await getRide(rideId)
    if (!ride?.id) throw new Error('Ride not returned')
    cacheRideSnapshot(ride)
    return { ride, source: 'supabase', note: '' }
  } catch (error) {
    const reason = describeApiError(error)
    const fromLink = readRideFromParams(rideId, params)

    if (snapshot) {
      return {
        ride: snapshot,
        source: 'snapshot',
        note: `${RIDE_SOURCE_NOTES.snapshot} (${reason})`,
      }
    }
    if (fromLink) {
      return {
        ride: fromLink,
        source: 'link',
        note: `${RIDE_SOURCE_NOTES.link} (${reason})`,
      }
    }
    return {
      ride: buildDemoRide(rideId),
      source: 'demo',
      note: `${RIDE_SOURCE_NOTES.demo} (${reason})`,
    }
  }
}
