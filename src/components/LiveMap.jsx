import { useEffect } from 'react'
import L from 'leaflet'
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet'

const DEFAULT_CENTER = [28.6517, 77.429]
const DEFAULT_ZOOM = 13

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

function FitBounds({ pickup, drop, routeCoords }) {
  const map = useMap()

  const pickupLat = hasCoords(pickup) ? Number(pickup.lat) : null
  const pickupLng = hasCoords(pickup) ? Number(pickup.lng) : null
  const dropLat = hasCoords(drop) ? Number(drop.lat) : null
  const dropLng = hasCoords(drop) ? Number(drop.lng) : null

  useEffect(() => {
    const points = []

    if (Array.isArray(routeCoords) && routeCoords.length > 0) {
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

    if (pickupLat !== null && pickupLng !== null) {
      points.push([pickupLat, pickupLng])
    }
    if (dropLat !== null && dropLng !== null) {
      points.push([dropLat, dropLng])
    }

    if (points.length >= 2) {
      const bounds = L.latLngBounds(points)
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15, animate: true })
    } else if (points.length === 1) {
      map.setView(points[0], 14, { animate: true })
    }
  }, [map, pickupLat, pickupLng, dropLat, dropLng, routeCoords])

  return null
}

export default function LiveMap({
  pickup = null,
  drop = null,
  driverPos = null,
  routeCoords = [],
  isOffRoute = false,
}) {
  const validPickup = hasCoords(pickup)
  const validDrop = hasCoords(drop)
  const validDriver = hasCoords(driverPos)

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm">
      {isOffRoute && (
        <div className="pointer-events-none absolute top-3 right-3 z-[400] rounded-full border border-red-300 bg-red-600/95 px-3 py-1 text-xs font-semibold text-white shadow">
          Off-Route Detour Detected
        </div>
      )}

      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        className="z-0 h-[420px] w-full md:h-[560px]"
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <FitBounds pickup={pickup} drop={drop} routeCoords={routeCoords} />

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
    </div>
  )
}
