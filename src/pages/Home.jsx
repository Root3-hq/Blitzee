import { Link } from 'react-router-dom'

export default function Home() {
  return (
    <section className="flex flex-col items-center gap-6 py-16 text-center">
      <h1 className="text-4xl font-black tracking-tight sm:text-5xl">
        Rides in a blitz.
      </h1>
      <p className="max-w-xl text-slate-600">
        Blitzee connects riders with nearby drivers in seconds. Book a ride,
        track it live, and arrive safe.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/rider"
          className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Book a ride
        </Link>
        <Link
          to="/driver"
          className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
        >
          Drive with Blitzee
        </Link>
      </div>
    </section>
  )
}
