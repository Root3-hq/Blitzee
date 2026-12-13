/**
 * CO₂ saved per trip.
 *
 * Baseline: a solo petrol car on the same trip. Every Blitzee vehicle is
 * compared against it, and a shared trip divides the vehicle's footprint
 * between the riders on board (so sharing always saves more).
 *
 *   saved = km × 0.171 − (km × vehicleFactor) ÷ riders
 *
 * Vehicle factors are grams of CO₂ per km converted to kg, taken from typical
 * tank-to-wheel figures: a petrol car ≈ 170 g/km, a petrol/CNG auto ≈ 75 g/km,
 * a motorcycle ≈ 45 g/km. EVs are charged on the India grid, 0.71 kg CO₂/kWh,
 * at 0.10 kWh/km (EV auto) and 0.15 kWh/km (EV cab).
 */

export const SOLO_PETROL_BASELINE_KG_PER_KM = 0.171

export const CO2_FACTORS_KG_PER_KM = {
  bike: 0.045,
  auto: 0.075,
  cab: 0.171,
  ev_auto: 0.071,
  ev_cab: 0.107,
}

export const CO2_FORMULA_NOTE =
  'CO₂ saved = km × 0.171 kg (solo petrol-car baseline) − (km × vehicle factor) ÷ riders on board. Factors: EV auto 0.071, EV cab 0.107, auto 0.075, cab 0.171, bike 0.045 kg/km. EVs use the India grid at 0.71 kg CO₂/kWh.'

/** The tailpipe factor for a vehicle type, falling back to a petrol auto. */
export function co2Factor(vehicleType) {
  return CO2_FACTORS_KG_PER_KM[vehicleType] ?? CO2_FACTORS_KG_PER_KM.auto
}

/** kg of CO₂ saved on this trip versus the same trip alone in a petrol car. */
export function co2SavedKg({ km = 0, vehicleType = 'auto', riders = 1 } = {}) {
  const safeKm = Math.max(0, Number(km) || 0)
  const count = Math.max(1, Math.round(Number(riders) || 1))
  const saved = safeKm * SOLO_PETROL_BASELINE_KG_PER_KM - (safeKm * co2Factor(vehicleType)) / count
  return Math.round(Math.max(0, saved) * 1000) / 1000
}

export function formatCo2(kg) {
  return `${Number(kg || 0).toFixed(2)} kg`
}

/**
 * Reads a ride row. `rides.co2_saved_kg` is used when it exists (the database
 * writes it on booking), and the value is recomputed from distance and vehicle
 * type when the column has not been migrated yet — or when a shared trip knows
 * how many riders are actually on board, which the stored value cannot.
 */
export function co2SavedFromRide(ride, riders) {
  if (!ride) return 0

  const count = Math.max(
    1,
    Math.round(Number(riders ?? (ride.is_shared ? 2 : 1)) || 1),
  )
  const stored = Number(ride.co2_saved_kg)

  if (count <= 1 && Number.isFinite(stored) && stored > 0) {
    return Math.round(stored * 1000) / 1000
  }

  return co2SavedKg({
    km: ride.distance_km,
    vehicleType: ride.vehicle_type,
    riders: count,
  })
}
