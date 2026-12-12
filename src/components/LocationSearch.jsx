import { useEffect, useId, useRef, useState } from 'react'
import { Loader2, LocateFixed, MapPin, X } from 'lucide-react'
import {
  MIN_QUERY_LENGTH,
  getCurrentPosition,
  reverseGeocode,
  searchPlaces,
} from '../lib/geo.js'

const DEBOUNCE_MS = 450

/**
 * Type-ahead place field. Typing searches OpenStreetMap and every suggestion
 * carries real coordinates, so picking one pins the exact spot on the map.
 */
export default function LocationSearch({
  label = 'Pickup',
  placeholder = 'Enter a location',
  value = null,
  onSelect,
  onClear,
  onFocus,
  accent = 'emerald',
}) {
  const inputId = useId()
  const containerRef = useRef(null)
  const [draft, setDraft] = useState(null)
  const [pinnedValue, setPinnedValue] = useState(value)
  const [search, setSearch] = useState({ query: '', places: [], error: '' })
  const [isOpen, setIsOpen] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  // Adjusting state when a place is pinned from outside (map tap, GPS) is the
  // React-recommended alternative to a syncing effect.
  if (value !== pinnedValue) {
    setPinnedValue(value)
    setDraft(null)
  }

  const selectedName = value?.name ?? ''
  const query = draft ?? selectedName
  const text = query.trim()
  const isSearchable = text.length >= MIN_QUERY_LENGTH && text !== selectedName
  const places = search.query === text ? search.places : []
  const error = search.query === text ? search.error : ''
  const isSearching = isSearchable && search.query !== text

  useEffect(() => {
    if (!isSearchable || search.query === text) return

    let ignore = false
    const timer = setTimeout(async () => {
      try {
        const found = await searchPlaces(text)
        if (ignore) return
        setSearch({
          query: text,
          places: found,
          error:
            found.length === 0
              ? 'No match found. Try a landmark, or tap the map to pin it.'
              : '',
        })
      } catch {
        if (ignore) return
        setSearch({
          query: text,
          places: [],
          error: 'Place search is unreachable right now. Tap the map to pin it.',
        })
      }
    }, DEBOUNCE_MS)

    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [text, isSearchable, search.query])

  // Close the suggestion list on an outside click.
  useEffect(() => {
    function onPointerDown(event) {
      if (!containerRef.current?.contains(event.target)) setIsOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  function choose(place) {
    if (!place) return
    setDraft(place.name)
    setSearch({ query: place.name, places: [], error: '' })
    setIsOpen(false)
    setActiveIndex(-1)
    onSelect?.(place)
  }

  function handleClear() {
    setDraft(null)
    setSearch({ query: '', places: [], error: '' })
    setIsOpen(false)
    onClear?.()
  }

  async function handleLocate() {
    setIsLocating(true)

    const coords = await getCurrentPosition()
    if (!coords) {
      setSearch({
        query: text,
        places: [],
        error: 'Could not read your location. Type a place or tap the map.',
      })
      setIsLocating(false)
      return
    }

    const place = (await reverseGeocode(coords.lat, coords.lng)) ?? coords
    choose(place)
    setIsLocating(false)
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter') {
      if (places.length > 0) {
        event.preventDefault()
        choose(places[activeIndex] ?? places[0])
      }
      return
    }

    if (event.key === 'Escape') {
      setIsOpen(false)
      return
    }

    if (!isOpen || places.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % places.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (index - 1 + places.length) % places.length)
    }
  }

  const dotClass = accent === 'rose' ? 'text-rose-600' : 'text-emerald-600'

  return (
    <div ref={containerRef} className="relative block">
      <div className="mb-1 flex items-center justify-between">
        <label
          htmlFor={inputId}
          className="flex items-center gap-1.5 text-sm font-medium text-slate-700"
        >
          <MapPin className={`h-3.5 w-3.5 ${dotClass}`} />
          {label}
        </label>
        {value && (
          <button
            type="button"
            onClick={handleClear}
            className="flex items-center gap-0.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={`${inputId}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          value={query}
          placeholder={placeholder}
          onChange={(event) => {
            setDraft(event.target.value)
            setIsOpen(true)
          }}
          onFocus={() => {
            onFocus?.()
            if (places.length > 0) setIsOpen(true)
          }}
          onKeyDown={handleKeyDown}
          className={`w-full rounded-xl border px-3 py-2.5 pr-16 text-sm text-slate-900 outline-none transition focus:ring-2 ${
            value
              ? 'border-emerald-300 bg-emerald-50/40 focus:border-emerald-500 focus:ring-emerald-100'
              : 'border-slate-300 focus:border-slate-900 focus:ring-slate-100'
          }`}
        />

        <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
          {isSearching && (
            <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
          )}
          <button
            type="button"
            onClick={handleLocate}
            disabled={isLocating}
            title="Use my current location"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
          >
            {isLocating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LocateFixed className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {value && (
        <p className="mt-1 truncate text-[11px] font-medium text-emerald-700">
          Pinned · {Number(value.lat).toFixed(5)}, {Number(value.lng).toFixed(5)}
        </p>
      )}

      {error && !value && (
        <p className="mt-1 text-[11px] font-medium text-amber-700">{error}</p>
      )}

      {isOpen && places.length > 0 && (
        <ul
          id={`${inputId}-list`}
          role="listbox"
          className="absolute z-[600] mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
        >
          {places.map((place, index) => (
            <li key={place.id}>
              <button
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(place)}
                className={`block w-full px-3 py-2 text-left transition ${
                  index === activeIndex ? 'bg-slate-100' : 'bg-white'
                }`}
              >
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {place.name}
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {place.label}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
