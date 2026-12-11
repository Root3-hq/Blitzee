import { useState } from 'react'
import FareCard from '../components/FareCard.jsx'
import LiveMap from '../components/LiveMap.jsx'
import LocationSearch from '../components/LocationSearch.jsx'

export default function Rider() {
  const [pickup, setPickup] = useState('')
  const [drop, setDrop] = useState('')

  return (
    <section className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold">Book a ride</h1>
        <LocationSearch label="Pickup" value={pickup} onChange={setPickup} />
        <LocationSearch
          label="Drop-off"
          placeholder="Where to?"
          value={drop}
          onChange={setDrop}
        />
        <FareCard />
        <button
          type="button"
          className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Request ride
        </button>
      </div>
      <LiveMap />
    </section>
  )
}
