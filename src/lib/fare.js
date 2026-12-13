/**
 * Fare model for Blitzee. Every rate is a named constant so pricing can be
 * tuned in one place instead of hunting through JSX.
 */

// EV options come first on purpose: they save the most CO₂ per trip, so the
// booking screen lists them ahead of the petrol vehicles.
export const VEHICLE_TYPES = [
  {
    id: 'ev_auto',
    label: 'EV Auto',
    seats: 3,
    etaMin: 5,
    blurb: 'Zero tailpipe',
    eco: true,
    base: 29,
    perKm: 12,
  },
  {
    id: 'ev_cab',
    label: 'EV Cab',
    seats: 4,
    etaMin: 6,
    blurb: 'Eco comfort',
    eco: true,
    base: 49,
    perKm: 16,
  },
  {
    id: 'bike',
    label: 'Bike',
    seats: 1,
    etaMin: 3,
    blurb: 'Fastest',
    eco: false,
    base: 15,
    perKm: 7,
  },
  {
    id: 'auto',
    label: 'Auto',
    seats: 3,
    etaMin: 5,
    blurb: 'Best value',
    eco: false,
    base: 25,
    perKm: 11,
  },
  {
    id: 'cab',
    label: 'Cab',
    seats: 4,
    etaMin: 7,
    blurb: 'Most space',
    eco: false,
    base: 45,
    perKm: 15,
  },
]

export const DEFAULT_VEHICLE_TYPE = 'auto'

/** The locked rate card — the same numbers book_ride() charges in backend.sql. */
export const VEHICLE_RATES = Object.fromEntries(
  VEHICLE_TYPES.map(({ id, base, perKm }) => [id, { base, perKm }]),
)

const INCLUDED_KM = 2
const PER_MIN = { bike: 0.8, auto: 1.2, cab: 1.8, ev_auto: 1.2, ev_cab: 1.8 }
const MIN_FARE = { bike: 30, auto: 45, cab: 70, ev_auto: 45, ev_cab: 70 }
const SHARED_DISCOUNT = 0.25
const PLATFORM_FEE = 5
const GST_RATE = 0.05
const PEAK_SURGE = 1.2
const PEAK_HOURS = [
  [8, 10],
  [18, 21],
]

function rate(table, vehicleType) {
  return table[vehicleType] ?? table[DEFAULT_VEHICLE_TYPE]
}

function isPeakHour(date) {
  const hour = date.getHours()
  return PEAK_HOURS.some(([from, to]) => hour >= from && hour < to)
}

/**
 * Builds an itemised fare so the UI can show the breakdown in the ride window.
 * `at` is injectable so the peak-hour surge is testable.
 */
export function computeFare({
  distanceKm = 0,
  durationMin = 0,
  vehicleType = DEFAULT_VEHICLE_TYPE,
  isShared = false,
  tipAmount = 0,
  at = new Date(),
} = {}) {
  const safeKm = Math.max(0, Number(distanceKm) || 0)
  const safeMin = Math.max(0, Number(durationMin) || 0)
  const chargeableKm = Math.max(0, safeKm - INCLUDED_KM)

  const rates = VEHICLE_RATES[vehicleType] ?? VEHICLE_RATES[DEFAULT_VEHICLE_TYPE]
  const baseFare = rates.base
  const distanceFare = chargeableKm * rates.perKm
  const timeFare = safeMin * rate(PER_MIN, vehicleType)
  const surgeMultiplier = isPeakHour(at) ? PEAK_SURGE : 1

  const subtotal = (baseFare + distanceFare + timeFare) * surgeMultiplier
  const sharedDiscount = isShared ? subtotal * SHARED_DISCOUNT : 0
  const discounted = subtotal - sharedDiscount
  const afterMinimum = Math.max(discounted, rate(MIN_FARE, vehicleType))
  const platformFee = PLATFORM_FEE
  const gst = (afterMinimum + platformFee) * GST_RATE
  const total = Math.round(afterMinimum + platformFee + gst + (Number(tipAmount) || 0))

  return {
    vehicleType,
    distanceKm: Math.round(safeKm * 10) / 10,
    durationMin: Math.round(safeMin),
    baseFare: Math.round(baseFare),
    distanceFare: Math.round(distanceFare),
    timeFare: Math.round(timeFare),
    surgeMultiplier,
    sharedDiscount: Math.round(sharedDiscount),
    minimumApplied: Math.round(afterMinimum) > Math.round(discounted),
    platformFee: Math.round(platformFee),
    gst: Math.round(gst),
    tipAmount: Math.round(Number(tipAmount) || 0),
    total,
  }
}

/** One call for the price list shown in the booking window. */
export function fareOptions(params) {
  return VEHICLE_TYPES.map((vehicle) => ({
    ...vehicle,
    fare: computeFare({ ...params, vehicleType: vehicle.id }),
  }))
}

export function formatRupees(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`
}
