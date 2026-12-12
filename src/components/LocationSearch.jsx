import { useEffect, useId, useRef, useState } from 'react'
import { Loader2, MapPin, X } from 'lucide-react'

const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search'
const DEBOUNCE_MS = 500
const MIN_QUERY_LENGTH = 3
const RESULT_LIMIT = 5      

// One-click locations so a live demo never waits on the network.
const QUICK_PICKS = [
  { name: 'Ghaziabad Railway Station', lat: 28.6517, lng: 77.429 },
  { name: 'Shaheed Sthal Metro', lat: 28.6706, lng: 77.4156 },
  { name: 'Indirapuram Habitat Centre', lat: 28.6416, lng: 77.3712 },
  { name: 'Noida Sector 62 Metro', lat: 28.6279, lng: 77.3724 },
]

function shortenPlaceName(displayName = '') {
  return displayName
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(', ')
}

export default function LocationSearch({
  label = 'Location',
  placeholder = 'Search a place in India',
  value = null,
  onSelect,
  // Legacy support: callers passing a plain string value + onChange keep working.
  onChange,
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [focused, setFocused] = useState(false)

  const latestRequest = useRef(0)
  // Set when we write the input text ourselves, so the search effect below skips it.
  const skipSearchRef = useRef(false)
  const containerRef = useRef(null)
  const inputId = useId()

  const selectedName = typeof value === 'string' ? value : value?.name ?? ''
  // While the field is focused the typed text wins, otherwise show the confirmed pick.
  const inputValue = focused ? query : selectedName || query
  const trimmedQuery = query.trim()

  useEffect(() => {
    // A programmatic text update (suggestion click / quick pick) must never search again.
    if (skipSearchRef.current) {
      skipSearchRef.current = false
      return undefined
    }
    // Only an actively typed query opens the dropdown and hits the network.
    if (!isOpen || trimmedQuery.length < MIN_QUERY_LENGTH) return undefined

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const requestId = latestRequest.current + 1
      latestRequest.current = requestId
      setLoading(true)
      setError('')

      try {
        const url = `${NOMINATIM_ENDPOINT}?format=json&countrycodes=in&limit=${RESULT_LIMIT}&q=${encodeURIComponent(trimmedQuery)}`
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        })
        if (!response.ok) throw new Error(`Nominatim responded ${response.status}`)

        const data = await response.json()
        if (latestRequest.current !== requestId) return

        const places = Array.isArray(data)
          ? data.filter((item) => item.display_name && item.lat && item.lon)
          : []
        setResults(places.slice(0, RESULT_LIMIT))
        setIsOpen(true)
      } catch (err) {
        if (err.name === 'AbortError' || latestRequest.current !== requestId) return
        setResults([])
        setError('Could not load places right now. Pick a quick location below.')
      } finally {
        if (latestRequest.current === requestId) setLoading(false)
      }
    }, DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [isOpen, trimmedQuery])

  // Close the dropdown on Escape or on any click outside the component.
  useEffect(() => {
    if (!isOpen) return undefined

    function handlePointerDown(event) {
      if (!containerRef.current?.contains(event.target)) setIsOpen(false)
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  function emitSelection(selection) {
    if (onSelect) onSelect(selection)
    else onChange?.(selection)
  }

  function handleSelect(place) {
    // Keep the picked name in the box without re-running Nominatim for it.
    skipSearchRef.current = true
    setIsOpen(false)
    setResults([])
    setError('')
    setQuery(place.name)
    emitSelection({ name: place.name, lat: place.lat, lng: place.lng })
  }

  function handleInputChange(event) {
    const next = event.target.value
    // A real keystroke clears any pending skip and re-arms the search.
    skipSearchRef.current = false
    setQuery(next)
    setError('')
    setIsOpen(next.trim().length >= MIN_QUERY_LENGTH)
  }

  function handleClear() {
    setQuery('')
    setResults([])
    setError('')
    skipSearchRef.current = true
    setIsOpen(false)
    emitSelection(null)
  }

  const showHint =
    !loading && !error && results.length === 0 && trimmedQuery.length >= MIN_QUERY_LENGTH
  const showDropdown = isOpen && (loading || Boolean(error) || results.length > 0 || showHint)

  return (
    <div
      ref={containerRef}
      className="relative"
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setFocused(false)
        setIsOpen(false)
      }}
    >
      <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>

      <div className="relative">
        <MapPin
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={`${inputId}-results`}
          aria-autocomplete="list"
          value={inputValue}
          placeholder={placeholder}
          onChange={handleInputChange}
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
        />
        {loading ? (
          <Loader2
            className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
            aria-hidden="true"
          />
        ) : inputValue ? (
          <button
            type="button"
            onClick={handleClear}
            aria-label={`Clear ${label}`}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {showDropdown && (
        <div
          id={`${inputId}-results`}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          {loading && results.length === 0 && (
            <p className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Searching places…
            </p>
          )}
          {error && <p className="px-3 py-3 text-sm text-amber-700">{error}</p>}
          {showHint && (
            <p className="px-3 py-3 text-sm text-slate-500">
              No places found. Try another spelling or use a quick location below.
            </p>
          )}
          {results.map((item, index) => {
            const name = shortenPlaceName(item.display_name)
            return (
              <button
                key={`${item.place_id ?? name}-${index}`}
                type="button"
                role="option"
                aria-selected={selectedName === name}
                onClick={() =>
                  handleSelect({
                    name,
                    lat: parseFloat(item.lat),
                    lng: parseFloat(item.lon),
                  })
                }
                className="flex w-full items-start gap-2.5 border-t border-slate-100 px-3 py-2.5 text-left transition hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-900">{name}</span>
                  <span className="mt-0.5 block truncate text-xs text-slate-500">
                    {item.display_name}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          Quick picks
        </p>
        <div className="flex flex-wrap gap-2">
          {QUICK_PICKS.map((place) => {
            const active = selectedName === place.name
            return (
              <button
                key={place.name}
                type="button"
                onClick={() => handleSelect(place)}
                className={
                  active
                    ? 'inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition'
                    : 'inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-900 hover:text-slate-900'
                }
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {place.name}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
