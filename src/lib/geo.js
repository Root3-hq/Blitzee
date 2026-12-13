/**
 * Free-text place search and reverse geocoding on top of OpenStreetMap's
 * Nominatim service. No API key required, but Nominatim asks for at most one
 * request per second, so callers must debounce (LocationSearch does).
 *
 * The distance helpers at the bottom are shared by ride matching (1.0 km
 * corridor) and driver dispatch (1.5 km radius).
 */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org'
const EARTH_RADIUS_KM = 6371
const KM_PER_DEG_LAT = 110.574
const SEARCH_TIMEOUT_MS = 6000
const SEARCH_LIMIT = 5
const MIN_QUERY_LENGTH = 3

function withTimeout(ms) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return { signal: controller.signal, done: () => clearTimeout(timer) }
}

function toPlace(item) {
  const lat = Number(item.lat)
  const lng = Number(item.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const label = String(item.display_name || '').trim()
  const shortName =
    item.name || label.split(',')[0]?.trim() || `${lat.toFixed(4)}, ${lng.toFixed(4)}`

  return {
    id: String(item.place_id ?? `${lat},${lng}`),
    name: shortName,
    label: label || shortName,
    lat,
    lng,
  }
}

/**
 * Returns up to `limit` matching places for a typed query.
 * Throws on network failure so the caller can show a retry hint.
 */
export async function searchPlaces(query, { limit = SEARCH_LIMIT } = {}) {
  const text = String(query || '').trim()
  if (text.length < MIN_QUERY_LENGTH) return []

  const url =
    `${NOMINATIM_BASE}/search?format=jsonv2&addressdetails=1` +
    `&limit=${limit}&accept-language=en&q=${encodeURIComponent(text)}`

  const { signal, done } = withTimeout(SEARCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
    if (!response.ok) {
      throw new Error(`Place search failed (${response.status})`)
    }
    const data = await response.json()
    if (!Array.isArray(data)) return []
    return data.map(toPlace).filter(Boolean)
  } finally {
    done()
  }
}

/** Turns map coordinates into a human readable place (used for map taps). */
export async function reverseGeocode(lat, lng) {
  const numericLat = Number(lat)
  const numericLng = Number(lng)
  if (!Number.isFinite(numericLat) || !Number.isFinite(numericLng)) return null

  const url =
    `${NOMINATIM_BASE}/reverse?format=jsonv2&zoom=16&accept-language=en` +
    `&lat=${numericLat}&lon=${numericLng}`

  const { signal, done } = withTimeout(SEARCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error('Reverse geocoding failed')
    const data = await response.json()
    if (!data || data.error) return null

    const label = String(data.display_name || '').trim()
    return {
      id: String(data.place_id ?? `${numericLat},${numericLng}`),
      name: data.name || label.split(',')[0]?.trim() || 'Dropped pin',
      label: label || 'Dropped pin',
      lat: numericLat,
      lng: numericLng,
    }
  } finally {
    done()
  }
}

/** Best-effort browser location; resolves null when unavailable or denied. */
export function getCurrentPosition({ timeoutMs = 8000 } = {}) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null)
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude)
        const lng = Number(position.coords.longitude)
        resolve(
          Number.isFinite(lat) && Number.isFinite(lng)
            ? { lat, lng, name: 'My current location', label: 'My current location' }
            : null,
        )
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    )
  })
}

export { MIN_QUERY_LENGTH }

function toRadians(degrees) {
  return (Number(degrees) * Math.PI) / 180
}

/** Great-circle distance in km between two {lat,lng} points (Haversine). */
export function haversineKm(from, to) {
  const lat1 = Number(from?.lat)
  const lng1 = Number(from?.lng)
  const lat2 = Number(to?.lat)
  const lng2 = Number(to?.lng)
  if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return 0

  const dLat = toRadians(lat2 - lat1)
  const dLng = toRadians(lng2 - lng1)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Moves a point by a north/east offset in km. Small-distance approximation,
 * which is all a demo co-rider needs to sit a few hundred metres away.
 */
export function offsetPointKm(point, { northKm = 0, eastKm = 0 } = {}) {
  const lat = Number(point?.lat)
  const lng = Number(point?.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const latDeg = Number(northKm) / KM_PER_DEG_LAT
  const lngDeg =
    Number(eastKm) / (KM_PER_DEG_LAT * Math.max(0.2, Math.cos(toRadians(lat))))

  return { lat: lat + latDeg, lng: lng + lngDeg }
}

/**
 * Perpendicular distance in km from `point` to the `from`→`to` corridor.
 * Used to decide whether a co-rider's drop-off sits along the planned route.
 */
export function distanceToSegmentKm(point, from, to) {
  if (!point || !from || !to) return 0

  const lat = Number(point.lat)
  const lng = Number(point.lng)
  const lat1 = Number(from.lat)
  const lng1 = Number(from.lng)
  const lat2 = Number(to.lat)
  const lng2 = Number(to.lng)
  if (![lat, lng, lat1, lng1, lat2, lng2].every(Number.isFinite)) return 0

  const kmPerLng = KM_PER_DEG_LAT * Math.max(0.2, Math.cos(toRadians((lat1 + lat2) / 2)))
  const px = (lng - lng1) * kmPerLng
  const py = (lat - lat1) * KM_PER_DEG_LAT
  const bx = (lng2 - lng1) * kmPerLng
  const by = (lat2 - lat1) * KM_PER_DEG_LAT

  const lengthSq = bx * bx + by * by
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / lengthSq))
  const dx = px - t * bx
  const dy = py - t * by

  return Math.sqrt(dx * dx + dy * dy)
}
