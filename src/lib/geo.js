/**
 * Free-text place search and reverse geocoding on top of OpenStreetMap's
 * Nominatim service. No API key required, but Nominatim asks for at most one
 * request per second, so callers must debounce (LocationSearch does).
 */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org'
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
