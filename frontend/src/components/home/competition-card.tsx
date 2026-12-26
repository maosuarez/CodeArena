"use client"

import { useEffect, useState } from "react"
import { CheckCircle, Star, Target, Trophy, Zap } from "lucide-react"
import { MazeArt, zoneOf } from "@/components/home/maze-art"
import { Badge } from "@/components/ui/badge"
import { formatBogota } from "@/lib/bogota-time"
import { hashOf } from "@/lib/mini-maze"
import { competitionClock, formatClock } from "@/lib/competition-clock"
import type { Competition } from "@/lib/types"

const ICONS = [Trophy, Star, Target, Zap]
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** La hora actual, segundo a segundo. */
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return now
}

const LiveBadge = () => (
  <Badge data-tone="green" className="tone-gradient animate-bounce text-sm font-bold shadow-lg"><span aria-hidden="true">🔴</span> En vivo</Badge>
)

function Countdown({ competition }: { competition: Competition }) {
  const { status, secondsLeft } = competitionClock(competition, useNow())
  const days = Math.floor(secondsLeft / 86_400)
  if (status === "ended") return null
  return (
    <div role="timer">
      <p className="text-xs font-medium text-muted-foreground">{status === "active" ? "Termina en" : "Empieza en"}</p>
      <p className="font-mono text-3xl font-bold leading-tight tracking-tight tabular-nums">
        {days > 0 ? `${days} d ${Math.floor((secondsLeft % 86_400) / 3600)} h` : formatClock(secondsLeft)}
      </p>
    </div>
  )
}

const dateOf = (c: Competition, options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" }) =>
  formatBogota(c.start_time ?? c.date, { day: "numeric", month: "long", ...options })

const enter = (index: number) => ({ animationDelay: `${Math.min(index, 6) * 70}ms` })
const ENTER = "animate-in fill-mode-backwards fade-in slide-in-from-bottom-3 duration-500"

const Enrolled = () => (
  <span className="flex items-center gap-1 text-sm font-medium text-success"><CheckCircle className="h-4 w-4" />Ya estás inscrito</span>
)

interface CardProps {
  competition: Competition
  joined: boolean
  /** Posición en la lista, para que aparezcan escalonadas. */
  index: number
  children: React.ReactNode
}

/** En vivo: a todo el ancho, con su color y una luz recorriendo su laberinto. */
export function LiveCard({ competition, joined, index, children }: CardProps) {
  const Icon = ICONS[(hashOf(competition.id) >>> 2) % ICONS.length]
  const facts = [
    { emoji: "👥", text: count(competition.teams.length, "equipo", "equipos") },
    { emoji: "🧩", text: count(competition.problems.length, "problema", "problemas") },
    { emoji: "📅", text: dateOf(competition) },
  ]
  return (
    <li
      data-testid="competition"
      style={{ "--zone": zoneOf(competition.id), ...enter(index) } as React.CSSProperties}
      className={`competition-card group flex flex-col overflow-hidden rounded-xl border bg-card ${ENTER}`}
    >
      <div className="competition-banner relative h-40 overflow-hidden border-b">
        <MazeArt id={competition.id} live cols={42} className="transition-transform duration-500 group-hover:scale-105 [mask-image:linear-gradient(90deg,transparent_20%,black_60%)]" />
        <div className="relative flex h-full flex-col items-start justify-between p-5">
          <LiveBadge />
          <Countdown competition={competition} />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 animate-pulse place-items-center rounded-lg bg-(--zone) text-background"><Icon className="h-5 w-5" /></span>
          <div className="min-w-0 space-y-1">
            <h3 className="text-balance text-xl font-bold leading-snug">{competition.title}</h3>
            {competition.description && <p className="line-clamp-2 text-sm text-muted-foreground">{competition.description}</p>}
          </div>
        </div>
        <ul className="flex flex-wrap gap-2">
          {facts.map(({ emoji, text }) => (
            <li key={text} className="flex items-center gap-1.5 rounded-md border border-(--zone)/40 bg-(--zone)/10 px-2 py-1 text-xs font-medium"><span aria-hidden="true">{emoji}</span>{text}</li>
          ))}
        </ul>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">{children}{joined && <Enrolled />}</div>
      </div>
    </li>
  )
}

/** Próxima: quieta, azul y con borde punteado, con la cuenta regresiva al frente. */
export function UpcomingCard({ competition, joined, children }: Omit<CardProps, "index">) {
  return (
    <li
      data-testid="competition"
      className="upcoming-card relative flex flex-col justify-between gap-5 overflow-hidden rounded-2xl border-2 border-dashed p-5"
    >
      <MazeArt id={competition.id} live={false} className="[mask-image:linear-gradient(90deg,transparent_55%,black)]" />
      <div className="relative flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-balance text-xl font-bold leading-snug">{competition.title}</h3>
        <Badge className="upcoming-badge shrink-0 rounded-full px-3 py-1 font-bold">Próxima</Badge>
      </div>
      <div className="relative text-(--upcoming-text)"><Countdown competition={competition} /></div>
      <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2">
        {children}
        {joined && <Enrolled />}
        <span className="text-sm text-muted-foreground">{dateOf(competition)}</span>
      </div>
    </li>
  )
}

/** Finalizada: fila sobria de dos líneas, sin movimiento. */
export function FinishedRow({ competition, children }: Omit<CardProps, "index" | "joined">) {
  const { winnerName, participants, teams, problems } = competition
  const facts = [
    count(teams.length, "equipo", "equipos"),
    participants && count(participants, "participante", "participantes"),
    count(problems.length, "problema", "problemas"),
    dateOf(competition, { year: "numeric" }),
  ].filter(Boolean)
  const result = winnerName ? `🏆 Ganó ${winnerName}` : competition.frozen ? "❄️ Resultado por revelar" : competition.resultsPending ? "Evaluando los últimos envíos" : "Sin ganador"
  return (
    <li data-testid="competition" className="flex flex-col gap-x-6 gap-y-3 px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="font-semibold">{competition.title}</h3>
          <span className="text-sm font-medium text-muted-foreground">{result}</span>
        </div>
        <p className="text-sm text-muted-foreground">{facts.join(" · ")}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">{children}</div>
    </li>
  )
}
