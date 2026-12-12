const PIN_MIN = 1000
const PIN_RANGE = 9000

/** Four-digit ride start PIN the rider reads out to the driver. */
export function generatePin() {
  const buffer = new Uint32Array(1)
  crypto.getRandomValues(buffer)
  return String(PIN_MIN + (buffer[0] % PIN_RANGE))
}
