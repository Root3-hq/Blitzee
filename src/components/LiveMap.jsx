import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { Crosshair, Loader2 } from 'lucide-react'

const DEFAULT_CENTER = [28.6517, 77.429]
const DEFAULT_ZOOM = 13
const SINGLE_POINT_ZOOM = 14
const MAX_FIT_ZOOM = 15
const COMPACT_BREAKPOINT_PX = 480

const pickupIcon = L.divIcon({
  className: 'blitzee-marker',
  html: `
    <div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(16,185,129,0.35);animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></span>
      <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#10b981;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
    </div>
  `,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
  popupAnchor: [0, -12],
})

const dropIcon = L.divIcon({
  className: 'blitzee-marker',
  html: `
    <div style="display:flex;flex-direction:column;align-items:center;">
      <div style="width:24px;height:24px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#ef4444;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <span style="width:7px;height:7px;border-radius:9999px;background:#ffffff;transform:rotate(45deg);"></span>
      </div>
    </div>
  `,
  iconSize: [24, 28],
  iconAnchor: [12, 26],
  popupAnchor: [0, -24],
})

const driverNormalIcon = L.divIcon({
  className: 'blitzee-marker',
  html: `
    <div style="width:32px;height:32px;border-radius:9999px;background:#facc15;border:3px solid #1d4ed8;box-shadow:0 3px 8px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;color:#0f172a;">
      ⚡
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  popupAnchor: [0, -16],
})

const driverOffRouteIcon = L.divIcon({
  className: 'blitzee-marker',
  html: `
    <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(239,68,68,0.45);border:2px solid #ef4444;"></span>
      <span style="position:relative;width:26px;height:26px;border-radius:9999px;background:#dc2626;border:2.5px solid #ffffff;box-shadow:0 3px 8px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;color:#ffffff;">
        !
      </span>
    </div>
  `,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  popupAnchor: [0, -18],
})

function hasCoords(point) {
  return (
    point &&
    Number.isFinite(Number(point.lat)) &&
    Number.isFinite(Number(point.lng))
  )
}

/** Every valid point the map should frame, route first so it wins the fit. */
function collectBoundsPoints(pickup, drop, routeCoords, driverPos) {
  const points = []

  if (Array.isArray(routeCoords)) {
    for (const coord of routeCoords) {
      if (
        Array.isArray(coord) &&
        Number.isFinite(coord[0]) &&
        Number.isFinite(coord[1])
      ) {
        points.push([coord[0], coord[1]])
      }
    }
  }

  for (const point of [pickup, drop, driverPos]) {
    if (hasCoords(point)) {
      points.push([Number(point.lat), Number(point.lng)])
    }
  }

  return points
}

/** Tighter framing on phones so pins never sit under the rounded edge. */
function fitPadding(map) {
  const width = map?.getSize?.().x ?? COMPACT_BREAKPOINT_PX
  return width < COMPACT_BREAKPOINT_PX ? [28, 28] : [48, 48]
}

function FitBounds({ pickup, drop, driverPos, routeCoords }) {
  const map = useMap()
  // A primitive signature keeps the effect from firing on every parent render.
  const signature = JSON.stringify(
    collectBoundsPoints(pickup, drop, routeCoords, driverPos),
  )

  useEffect(() => {
    const points = JSON.parse(signature)

    if (points.length >= 2) {
      const bounds = L.latLngBounds(points)
      map.fitBounds(bounds, {
        padding: fitPadding(map),
        maxZoom: MAX_FIT_ZOOM,
        animate: true,
      })
    } else if (points.length === 1) {
      map.setView(points[0], SINGLE_POINT_ZOOM, { animate: true })
    }
  }, [map, signature])

  return null
}

/**
 * Leaflet caches its own size, so a map inside a flex/grid column or one that
 * gets resized by a breakpoint needs an explicit invalidateSize().
 */
function MapResizer() {
  const map = useMap()

  useEffect(() => {
    const container = map.getContainer()
    const refresh = () => map.invalidateSize({ animate: false })

    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(refresh)
    observer?.observe(container)

    window.addEventListener('resize', refresh)
    window.addEventListener('orientationchange', refresh)
    const settleTimer = setTimeout(refresh, 250)

    return () => {
      clearTimeout(settleTimer)
      observer?.disconnect()
      window.removeEventListener('resize', refresh)
      window.removeEventListener('orientationchange', refresh)
    }
  }, [map])

  return null
}

function MapClickHandler({ onPick }) {
  useMapEvents({
    click(event) {
      onPick?.({
        lat: Number(event.latlng.lat),
        lng: Number(event.latlng.lng),
      })
    },
  })

  return null
}

export default function LiveMap({
  pickup = null,
  drop = null,
  driverPos = null,
  routeCoords = [],
  isOffRoute = false,
  isRouting = false,
  onMapPick = null,
  heightClass = 'h-[340px] sm:h-[420px] lg:h-[560px]',
  className = '',
}) {
  const mapRef = useRef(null)
  const [isReady, setIsReady] = useState(false)

  const validPickup = hasCoords(pickup)
  const validDrop = hasCoords(drop)
  const validDriver = hasCoords(driverPos)

  function handleRecenter() {
    const map = mapRef.current
    if (!map) return

    const points = collectBoundsPoints(pickup, drop, routeCoords, driverPos)
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), {
        padding: fitPadding(map),
        maxZoom: MAX_FIT_ZOOM,
        animate: true,
      })
    } else if (points.length === 1) {
      map.setView(points[0], SINGLE_POINT_ZOOM, { animate: true })
    }
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm ${className}`}
    >
      {isOffRoute && (
        <div className="pointer-events-none absolute top-3 right-3 z-[400] rounded-full border border-red-300 bg-red-600/95 px-3 py-1 text-xs font-semibold text-white shadow">
          Off-Route Detour Detected
        </div>
      )}

      {isRouting && (
        <div className="pointer-events-none absolute top-3 left-3 z-[400] flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-xs font-semibold text-slate-700 shadow">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Finding route…
        </div>
      )}

      <MapContainer
        ref={mapRef}
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        className={`z-0 min-h-[280px] w-full ${heightClass}`}
        scrollWheelZoom
        whenReady={() => setIsReady(true)}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapResizer />
        {onMapPick && <MapClickHandler onPick={onMapPick} />}

        <FitBounds
          pickup={pickup}
          drop={drop}
          driverPos={driverPos}
          routeCoords={routeCoords}
        />

        {Array.isArray(routeCoords) && routeCoords.length > 1 && (
          <Polyline
            positions={routeCoords}
            pathOptions={
              isOffRoute
                ? {
                    color: '#f97316',
                    weight: 5,
                    opacity: 0.9,
                    dashArray: '10, 10',
                  }
                : {
                    color: '#2563eb',
                    weight: 5,
                    opacity: 0.85,
                  }
            }
          />
        )}

        {validPickup && (
          <Marker
            position={[Number(pickup.lat), Number(pickup.lng)]}
            icon={pickupIcon}
          >
            <Popup>
              <div className="text-xs font-medium">
                <span className="font-bold text-emerald-700">Pickup:</span>{' '}
                {pickup.name || 'Selected Pickup'}
              </div>
            </Popup>
          </Marker>
        )}

        {validDrop && (
          <Marker
            position={[Number(drop.lat), Number(drop.lng)]}
            icon={dropIcon}
          >
            <Popup>
              <div className="text-xs font-medium">
                <span className="font-bold text-red-600">Drop:</span>{' '}
                {drop.name || 'Selected Drop'}
              </div>
            </Popup>
          </Marker>
        )}

        {validDriver && (
          <Marker
            position={[Number(driverPos.lat), Number(driverPos.lng)]}
            icon={isOffRoute ? driverOffRouteIcon : driverNormalIcon}
          >
            <Popup>
              <div className="text-xs font-medium">
                <span className="font-bold text-slate-900">
                  {isOffRoute ? 'Driver (Off-Route Alert!)' : 'Driver Live'}
                </span>
                <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                  {Number(driverPos.lat).toFixed(4)},{' '}
                  {Number(driverPos.lng).toFixed(4)}
                </div>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>

      <div className="pointer-events-none absolute right-3 bottom-3 z-[500] flex flex-col items-end gap-2">
        {onMapPick && (
          <span className="rounded-full bg-slate-900/85 px-2.5 py-1 text-[11px] font-medium text-white shadow">
            Tap the map to drop a pin
          </span>
        )}
        <button
          type="button"
          onClick={handleRecenter}
          disabled={!isReady}
          title="Re-centre map on this trip"
          className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow transition hover:bg-slate-50 disabled:opacity-40"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
