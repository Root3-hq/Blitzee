/**
 * Corridor ride-sharing and the per-km fare split.
 *
 * Two ways a second rider joins the same vehicle:
 *
 *  • corridor  — their pickup is within 1.0 km of ours and their drop-off sits
 *                on our pickup→drop corridor (within 1.0 km of the line), so a
 *                new shared booking can pick them up on the way.
 *  • en-route  — a ride already requested/active nearby has a pickup within
 *                1.0 km and a drop-off within 1.0 km of ours, so they take a
 *                vacant seat instead of a second vehicle being dispatched.
 *
 * Fares are then split by distance: each rider pays
 * `sharedPool × rider_km ÷ total_shared_km`, where the pool is built from the
 * locked base + per-km rates (with the ride-split discount) and every rider's
 * tip stays with that rider.
 */
import { DEFAULT_VEHICLE_TYPE, VEHICLE_RATES } from './fare.js'
import { distanceToSegmentKm, haversineKm, offsetPointKm } from './geo.js'

export const PICKUP_MATCH_RADIUS_KM = 1.0
export const DROP_MATCH_RADIUS_KM = 1.0
export const DISPATCH_RADIUS_KM = 1.5
export const SHARED_DISCOUNT_RATE = 0.38
export const ROAD_FACTOR = 1.3

/** Used when a driver has not granted GPS, so dispatch still has a position. */
export const SIMULATED_DRIVER_BASE = {
  lat: 28.6517,
  lng: 77.429,
  label: 'Simulated Delhi base',
}

const EN_ROUTE_STATUSES = ['requested', 'accepted', 'in_progress']

/** ev_auto → auto, ev_cab → cab: EVs dispatch to the same driver class. */
export function vehicleClass(vehicleType) {
  const id = String(vehicleType || '').toLowerCase()
  return id.startsWith('ev_') ? id.slice(3) : id
}

/** A point `km` along the pickup→drop corridor, shifted sideways by `sideKm`. */
function pointAtKm(pickup, drop, km, sideKm = 0) {
  const totalKm = haversineKm(pickup, drop)
  const t = totalKm > 0 ? Math.min(1, Math.max(0, km / totalKm)) : 0
  const base = {
    lat: pickup.lat + (drop.lat - pickup.lat) * t,
    lng: pickup.lng + (drop.lng - pickup.lng) * t,
  }

  const northKm = (drop.lat - pickup.lat) * 110.574
  const eastKm =
    (drop.lng - pickup.lng) * 110.574 * Math.cos((pickup.lat * Math.PI) / 180)
  const lengthKm = Math.hypot(northKm, eastKm) || 1

  return offsetPointKm(base, {
    northKm: (-eastKm / lengthKm) * sideKm,
    eastKm: (northKm / lengthKm) * sideKm,
  })
}

/**
 * Scores one candidate trip against ours. Returns the distances that drove the
 * decision so the UI can show "0.4 km away · on corridor" instead of a boolean.
 */
export function matchTrip(trip, candidate) {
  const pickupKm = haversineKm(trip?.pickup, candidate?.pickup)
  const dropKm = haversineKm(trip?.drop, candidate?.drop)
  const corridorKm = distanceToSegmentKm(candidate?.drop, trip?.pickup, trip?.drop)
  const riderKm =
    Number.isFinite(Number(candidate?.km)) && Number(candidate.km) > 0
      ? Number(candidate.km)
      : Math.round(haversineKm(candidate?.pickup, candidate?.drop) * ROAD_FACTOR * 10) / 10

  const pickupOk = pickupKm <= PICKUP_MATCH_RADIUS_KM
  const dropOk = dropKm <= DROP_MATCH_RADIUS_KM
  const corridorOk = corridorKm <= DROP_MATCH_RADIUS_KM
  const joinable = EN_ROUTE_STATUSES.includes(String(candidate?.status || ''))

  let mode = null
  if (joinable && pickupOk && dropOk) mode = 'en-route'
  else if (pickupOk && (dropOk || corridorOk)) mode = 'corridor'

  let reason = ''
  if (!mode) {
    if (!pickupOk) {
      reason = `Pickup ${pickupKm.toFixed(1)} km away — outside the 1.0 km radius`
    } else if (!dropOk && !corridorOk) {
      reason = `Drop-off ${dropKm.toFixed(1)} km away — not on this corridor`
    } else {
      reason = 'This trip cannot share your vehicle'
    }
  }

  return {
    ...candidate,
    pickupKm,
    dropKm,
    corridorKm,
    riderKm,
    mode,
    ok: Boolean(mode),
    reason,
  }
}

// Demo co-riders placed around whatever corridor the rider picked, so the match
// logic runs on real Haversine distances instead of hard-coded "matched" flags.
// `gender` + `verified` drive the Women's Safe-Split Shield (the She-Pool).
const DEMO_CANDIDATES = [
  {
    id: 'demo-enroute-priya',
    name: 'Priya S.',
    gender: 'female',
    verified: true,
    status: 'requested',
    pickupAtKm: 0.55,
    pickupSideKm: 0.15,
    dropBeforeKm: 0.25,
    dropSideKm: 0.12,
  },
  {
    id: 'demo-enroute-rahul',
    name: 'Rahul K.',
    gender: 'male',
    verified: true,
    status: 'in_progress',
    pickupAtKm: 0.25,
    pickupSideKm: 0.45,
    dropBeforeKm: 0.15,
    dropSideKm: -0.2,
  },
  {
    id: 'demo-corridor-farah',
    name: 'Farah Q.',
    gender: 'female',
    verified: true,
    status: 'requested',
    pickupAtKm: 0.4,
    pickupSideKm: 0.35,
    dropBeforeKm: -1.7,
    dropSideKm: 0.15,
  },
  {
    id: 'demo-corridor-arjun',
    name: 'Arjun D.',
    gender: 'male',
    verified: false,
    status: 'requested',
    pickupAtKm: 0.75,
    pickupSideKm: 0.25,
    dropBeforeKm: 0.3,
    dropSideKm: -0.15,
  },
  {
    id: 'demo-outside-sneha',
    name: 'Sneha M.',
    gender: 'female',
    verified: false,
    status: 'requested',
    pickupAtKm: 2.6,
    pickupSideKm: 1.1,
    dropBeforeKm: 0.1,
    dropSideKm: 0.05,
  },
]


/** The candidate trips the rider screen scores against the chosen corridor. */
export function demoCoRiderTrips(pickup, drop) {
  if (!pickup || !drop) return []
  const totalKm = haversineKm(pickup, drop)

  return DEMO_CANDIDATES.map((candidate) => ({
    id: candidate.id,
    name: candidate.name,
    gender: candidate.gender,
    verified: candidate.verified,
    status: candidate.status,

    pickup: pointAtKm(pickup, drop, candidate.pickupAtKm, candidate.pickupSideKm),
    drop: pointAtKm(
      pickup,
      drop,
      Math.max(0, totalKm - candidate.dropBeforeKm),
      candidate.dropSideKm,
    ),
  }))
}

/** True only for a co-rider the She-Pool may show and split with. */
export function isVerifiedFemale(coRider) {
  return coRider?.gender === 'female' && Boolean(coRider?.verified)
}

/**
 * Every demo candidate scored against this trip, matched ones first.
 *
 * With `womenOnlyPool` on (the Women's Safe-Split Shield) only verified female
 * co-riders survive the filter, so no male or unverified rider can reach the
 * split — the list the card renders and the fare it divides stay in step.
 */
export function findCoRiderMatches(pickup, drop, { womenOnlyPool = false } = {}) {
  const trip = { pickup, drop }
  return demoCoRiderTrips(pickup, drop)
    .filter((candidate) => !womenOnlyPool || isVerifiedFemale(candidate))
    .map((candidate) => matchTrip(trip, candidate))
    .sort((a, b) => {
      if (a.ok !== b.ok) return a.ok ? -1 : 1
      return a.pickupKm - b.pickupKm
    })
}


/**
 * Distance-proportional split of one shared vehicle's fare.
 *
 * riders: [{ id, name, km, tip, isMe }]
 * Each rider's locked fare is base + perKm × km; the pool is that total with the
 * ride-split discount applied once, and it is divided by `rider_km / total_km`
 * using the largest-remainder method so the rupees collected equal the pool.
 */
export function splitSharedFare({ riders = [], vehicleType = DEFAULT_VEHICLE_TYPE } = {}) {
  const rates = VEHICLE_RATES[vehicleType] ?? VEHICLE_RATES[DEFAULT_VEHICLE_TYPE]

  const rows = riders.map((rider, index) => {
    const km = Math.max(0, Number(rider.km) || 0)
    return {
      id: rider.id ?? `rider-${index}`,
      name: rider.name || `Rider ${index + 1}`,
      isMe: Boolean(rider.isMe),
      km,
      tip: Math.max(0, Math.round(Number(rider.tip) || 0)),
      lockedFare: Math.round(rates.base + rates.perKm * km),
    }
  })

  const totalKm = rows.reduce((sum, row) => sum + row.km, 0)
  const grossPool = rows.reduce((sum, row) => sum + row.lockedFare, 0)
  const pool = Math.round(grossPool * (1 - SHARED_DISCOUNT_RATE))

  const rawShares = rows.map((row) =>
    totalKm > 0 ? (pool * row.km) / totalKm : pool / Math.max(1, rows.length),
  )
  const shares = rawShares.map((value) => Math.floor(value))
  let remaining = pool - shares.reduce((sum, value) => sum + value, 0)

  const order = rawShares
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction)

  for (let i = 0; i < order.length && remaining > 0; i += 1) {
    shares[order[i].index] += 1
    remaining -= 1
  }

  return {
    base: rates.base,
    perKm: rates.perKm,
    totalKm,
    grossPool,
    pool,
    discount: grossPool - pool,
    rows: rows.map((row, index) => ({
      ...row,
      distanceShare: totalKm > 0 ? row.km / totalKm : 1 / Math.max(1, rows.length),
      splitFare: shares[index] ?? 0,
      payable: (shares[index] ?? 0) + row.tip,
    })),
  }
}
