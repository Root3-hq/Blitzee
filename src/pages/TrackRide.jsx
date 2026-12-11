import { useParams } from 'react-router-dom'
import LiveMap from '../components/LiveMap.jsx'
import SafetyShield from '../components/SafetyShield.jsx'

export default function TrackRide() {
  const { rideId } = useParams()

  return (
    <section className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <LiveMap />
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">Tracking ride</h1>
        <p className="text-sm text-slate-600">
          Ride ID: <span className="font-mono text-slate-900">{rideId}</span>
        </p>
        <SafetyShield />
      </div>
    </section>
  )
}
