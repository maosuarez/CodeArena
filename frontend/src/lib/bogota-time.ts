// The platform targets Bogotá (UTC-5, no DST) exclusively. Competition times
// must be converted through this fixed offset explicitly rather than through
// the browser's timezone, which silently produces hours-off values whenever
// the browser/host clock isn't set to Bogotá.
const BOGOTA_OFFSET_MS = -5 * 60 * 60 * 1000

/** Value for a datetime-local input: "2026-07-01T09:00". */
export function isoToBogotaInputValue(iso?: string): string {
  if (!iso) return ""
  const utcMs = new Date(iso).getTime()
  return Number.isNaN(utcMs) ? "" : new Date(utcMs + BOGOTA_OFFSET_MS).toISOString().slice(0, 16)
}

export function bogotaInputValueToIso(local: string): string | undefined {
  if (!local) return undefined
  const ms = new Date(`${local}:00-05:00`).getTime()
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString()
}

/** Reads a date written by hand: without an explicit zone, it is Bogotá time. */
export function parseBogota(text: string): string | undefined {
  const value = text.trim().replace(" ", "T")
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(value)
  const date = new Date(hasZone ? value : `${value}${value.includes("T") ? "" : "T00:00"}-05:00`)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

export const formatBogota = (iso: string | Date, options: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString("es-CO", { ...options, timeZone: "America/Bogota" })
