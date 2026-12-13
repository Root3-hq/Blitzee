import { Leaf } from 'lucide-react'
import { co2SavedKg } from '../lib/co2.js'

const SIZE_CLASS = {
  sm: 'gap-1 px-2 py-0.5 text-[10px]',
  md: 'gap-1.5 px-2.5 py-1 text-[11px]',
}

/** "0.96 kg CO₂ saved" chip, shared by the rider, driver and trip views. */
export default function Co2Badge({
  km = 0,
  vehicleType = 'auto',
  riders = 1,
  saved = null,
  size = 'sm',
  className = '',
}) {
  const value = Number.isFinite(Number(saved))
    ? Number(saved)
    : co2SavedKg({ km, vehicleType, riders })

  return (
    <span
      className={`inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 font-bold text-emerald-700 ${
        SIZE_CLASS[size] ?? SIZE_CLASS.sm
      } ${className}`}
    >
      <Leaf className="h-3 w-3" aria-hidden="true" />
      {value.toFixed(2)} kg CO₂ saved
    </span>
  )
}
