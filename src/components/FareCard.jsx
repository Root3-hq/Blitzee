export default function FareCard({
  distanceKm = 0,
  durationMin = 0,
  fare = 0,
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
      <div className="flex items-center justify-between text-slate-600">
        <span>Distance</span>
        <span className="font-medium text-slate-900">{distanceKm} km</span>
      </div>
      <div className="mt-1 flex items-center justify-between text-slate-600">
        <span>Duration</span>
        <span className="font-medium text-slate-900">{durationMin} min</span>
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-base font-semibold">
        <span>Estimated fare</span>
        <span>{fare}</span>
      </div>
    </div>
  )
}
