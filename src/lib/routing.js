const OSRM_TIMEOUT_MS = 5000
const EARTH_RADIUS_KM = 6371
const FALLBACK_ROAD_FACTOR = 1.3
const FALLBACK_INTERPOLATED_POINTS = 25
const FALLBACK_AVG_SPEED_KMH = 28

function toRadians(degrees) {
  return (degrees * Math.PI) / 180
}

function haversineKm(a, b) {
  const dLat = toRadians(b.lat - a.lat)
  const dLng = toRadians(b.lng - a.lng)
  const lat1 = toRadians(a.lat)
  const lat2 = toRadians(b.lat)

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

function buildFallbackRoute(pickup, drop) {
  const straightKm = haversineKm(pickup, drop)
  const distanceKm = Math.round(straightKm * FALLBACK_ROAD_FACTOR * 10) / 10
  const durationMin = Math.max(
    1,
    Math.round((distanceKm / FALLBACK_AVG_SPEED_KMH) * 60),
  )

  const coords = Array.from(
    { length: FALLBACK_INTERPOLATED_POINTS },
    (_, index) => {
      const t = index / (FALLBACK_INTERPOLATED_POINTS - 1)
      return [
        pickup.lat + (drop.lat - pickup.lat) * t,
        pickup.lng + (drop.lng - pickup.lng) * t,
      ]
    },
  )

  return { coords, distanceKm, durationMin }
}

/**
 * Fetches a driving route between pickup and drop using public OSRM,
 * falling back to an interpolated haversine route on error or 5s timeout.
 */
export async function getRoute(pickup, drop) {
  if (
    !pickup ||
    !drop ||
    !Number.isFinite(pickup.lat) ||
    !Number.isFinite(pickup.lng) ||
    !Number.isFinite(drop.lat) ||
    !Number.isFinite(drop.lng)
  ) {
    return { coords: [], distanceKm: 0, durationMin: 0 }
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS)

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${drop.lng},${drop.lat}?overview=full&geometries=geojson`
    const response = await fetch(url, { signal: controller.signal })

    if (!response.ok) {
      throw new Error(`OSRM request failed with status ${response.status}`)
    }

    const data = await response.json()
    const route = data?.routes?.[0]
    const rawCoords = route?.geometry?.coordinates

    if (!route || !Array.isArray(rawCoords) || rawCoords.length === 0) {
      throw new Error('OSRM returned an empty route')
    }

    const coords = rawCoords.map(([lng, lat]) => [lat, lng])
    const distanceKm = Math.round((route.distance / 1000) * 10) / 10
    const durationMin = Math.max(1, Math.round(route.duration / 60))

    return { coords, distanceKm, durationMin }
  } catch {
    return buildFallbackRoute(pickup, drop)
  } finally {
    clearTimeout(timeoutId)
  }
}
