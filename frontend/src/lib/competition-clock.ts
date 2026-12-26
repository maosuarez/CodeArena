import type { Competition } from "@/lib/types"

type Dates = Pick<Competition, "date" | "duration" | "start_time" | "end_time">

/** Fase y segundos hasta el próximo cambio (inicio o fin). */
export function competitionClock(competition: Dates, now = Date.now()): { status: "not_started" | "active" | "ended"; secondsLeft: number } {
  const start = new Date(competition.start_time ?? competition.date).getTime()
  const end = competition.end_time ? new Date(competition.end_time).getTime() : start + (competition.duration ?? 0) * 60_000
  if (now < start) return { status: "not_started", secondsLeft: Math.floor((start - now) / 1000) }
  if (now > end) return { status: "ended", secondsLeft: 0 }
  return { status: "active", secondsLeft: Math.floor((end - now) / 1000) }
}

export function formatClock(seconds: number | null): string {
  if (seconds === null) return "--:--:--"
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`
}
