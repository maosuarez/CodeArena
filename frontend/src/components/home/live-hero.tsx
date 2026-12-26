"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { MazeArt, zoneOf } from "@/components/home/maze-art"
import { usePolling } from "@/hooks/usePolling"
import { apiRequest } from "@/lib/api"
import { competitionClock, formatClock } from "@/lib/competition-clock"
import type { Competition } from "@/lib/types"
import { cn } from "@/lib/utils"

const HERO = "relative grid overflow-hidden rounded-xl border bg-card lg:grid-cols-[1.35fr_1fr]"
const CLOCK = "font-mono text-[clamp(3.25rem,13vw,5.75rem)] font-bold leading-none tracking-tighter tabular-nums"

export function LiveBadge() {
  return (
    <Badge data-tone="green" className="tone-gradient animate-bounce text-sm font-bold shadow-lg"><span aria-hidden="true">🔴</span> En vivo</Badge>
  )
}

/** La hora actual, segundo a segundo. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return now
}

function Clock({ competition, onEnd }: { competition: Competition; onEnd: () => void }) {
  const { status, secondsLeft } = competitionClock(competition, useNow())
  const ended = status === "ended"
  const latest = useRef(onEnd)
  latest.current = onEnd
  useEffect(() => { if (ended) latest.current() }, [ended])
  return (
    <p role="timer" aria-label="Tiempo restante" className={cn(CLOCK, secondsLeft <= 300 && "text-danger")}>
      {formatClock(secondsLeft)}
    </p>
  )
}

interface Row { id: string; name: string; avatar: string; points: number }
const SHOWN = 5

/** Los primeros puestos y, si queda más abajo, el equipo propio. */
function Scoreboard({ competitionId, teamDocId }: { competitionId: string; teamDocId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [frozen, setFrozen] = useState(false)
  const loadId = useRef(0)
  const load = useCallback(async () => {
    const id = ++loadId.current
    try {
      const { ranking, competition } = await apiRequest<{ ranking: Row[]; competition: { frozen: boolean } }>(`/ranking/${competitionId}`)
      if (id !== loadId.current) return
      setRows(ranking)
      setFrozen(competition.frozen)
    } catch {
      // Se conserva el último marcador; la próxima consulta lo intenta de nuevo.
    }
  }, [competitionId])
  useEffect(() => { load() }, [load])
  usePolling(load, 15_000)

  const mine = rows?.findIndex(r => r.id === teamDocId) ?? -1
  const shown = (rows ?? []).map((row, i) => ({ row, i })).filter(({ i }) => (mine >= SHOWN ? i < SHOWN - 1 || i === mine : i < SHOWN))
  return (
    <section aria-label="Marcador" className="relative border-t bg-background/60 p-5 sm:p-7 lg:border-l lg:border-t-0">
      <div className="mb-3 flex items-baseline justify-between gap-3 px-3">
        <h2 className="font-bold">Marcador</h2>
        <span className="text-sm text-muted-foreground">{frozen ? "❄️ Congelado" : rows && `${rows.length} ${rows.length === 1 ? "equipo" : "equipos"}`}</span>
      </div>
      {!rows ? <BoardSkeleton /> : rows.length === 0 ? (
        <p className="px-3 text-sm text-muted-foreground">Aún no hay equipos inscritos.</p>
      ) : (
        <ol>
          {shown.map(({ row, i }) => (
            <li key={row.id} aria-current={i === mine || undefined} className={cn("grid grid-cols-[1.75rem_2rem_1fr_auto] items-center rounded-lg px-3 py-2", i === mine && "bg-accent/20")}>
              <span className="font-mono text-lg font-bold text-muted-foreground">{i + 1}</span>
              <span aria-hidden="true">{row.avatar}</span>
              <span className="truncate font-semibold">{row.name}</span>
              <span className="pl-3 font-mono text-lg font-bold tabular-nums">{row.points}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

const BoardSkeleton = () => <div className="space-y-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>

export function LiveHero({ competition, teamDocId, children, onEnd }: {
  competition: Competition
  /** Id del documento del equipo, que es como lo identifica el ranking. */
  teamDocId: string
  /** Acción principal, según quién mira. */
  children: React.ReactNode
  onEnd: () => void
}) {
  return (
    <section aria-label="Competencia en vivo" style={{ "--zone": zoneOf(competition.id) } as React.CSSProperties} className={cn(HERO, "border-(--zone)")}>
      <div className="competition-banner relative overflow-hidden p-5 sm:p-7">
        <MazeArt id={competition.id} live cols={22} rows={10} className="[mask-image:linear-gradient(90deg,transparent_40%,black_85%)]" />
        <div className="relative space-y-5">
          <div className="space-y-2">
            <LiveBadge />
            <h1 className="text-balance text-2xl font-bold sm:text-3xl">{competition.title}</h1>
          </div>
          <Clock competition={competition} onEnd={onEnd} />
          <div className="flex flex-wrap gap-3">
            {children}
            <Button asChild variant="outline" size="lg"><Link href={`/ranking/${competition.id}`}>Ver ranking</Link></Button>
          </div>
        </div>
      </div>
      <Scoreboard competitionId={competition.id} teamDocId={teamDocId} />
    </section>
  )
}

/** La forma del inicio mientras se recupera la sesión. */
export function HomeSkeleton() {
  return (
    <div aria-busy="true" className="space-y-8">
      <div className={HERO}>
        <div className="space-y-5 p-5 sm:p-7">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-[clamp(3.25rem,13vw,5.75rem)] w-full max-w-sm" />
          <Skeleton className="h-11 w-56 max-w-full" />
        </div>
        <div className="border-t bg-background/60 p-5 sm:p-7 lg:border-l lg:border-t-0"><BoardSkeleton /></div>
      </div>
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
    </div>
  )
}
