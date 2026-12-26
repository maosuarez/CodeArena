"use client"

import { useState, useEffect, use, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/hooks/useAuth"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { ArrowLeft, Clock, Crown, Maximize, Medal, Minimize, Target, Trophy, Zap } from "lucide-react"
import { cn } from "@/lib/utils"
import { apiRequest } from "@/lib/api"
import { formatBogota } from "@/lib/bogota-time"
import { teamColor } from "@/lib/team-colors"
import { PodiumEntry } from "@/lib/types"
import { usePolling, useRefreshSoon } from "@/hooks/usePolling"
import { useRankingMoves, type Move } from "@/hooks/useRankingMoves"
import { PodiumCeremony, PodiumSection } from "@/components/competition/podium"
import { useCompetitionSocket } from "@/hooks/useCompetitionSocket"

type Rank = {
  id: string
  name: string
  avatar: string
  color: string
  members: string[]
  points: number
  solves: number
  totalTime: string
  lastSolve: string
  /** Desde que quien lo resolvió abrió el problema; null si no se midió. */
  lastSolveTime: string | null
  achievements: string[]
  isLastSolver: boolean
}

interface RankingCompetition {
  title: string
  teams: number
  totalSolved: number
  resTime: string
  endTime: string | null
  status: string
  resultsPending: boolean
  frozen: boolean
  frozenAt: string | null
  podium: PodiumEntry[]
  winner: string | null
  winnerName: string | null
}

// Las claves las asigna el backend según lo ocurrido (routes/ranking.py).
const ACHIEVEMENTS: Record<string, { icon: string; name: string; description: string }> = {
  "🚀-primero-en-resolver": { icon: "🚀", name: "Primero en resolver", description: "Resolvió un problema antes que nadie" },
  "🎯-sin-fallos": { icon: "🎯", name: "Sin fallos", description: "Dos o más problemas resueltos sin fallos que penalicen" },
  "🔥-más-resueltos": { icon: "🔥", name: "Más resueltos", description: "Nadie ha resuelto más problemas" },
}

function formatHHMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(n => String(n).padStart(2, "0")).join(":")
}

function Position({ position, scored }: { position: number; scored: boolean }) {
  if (scored && position === 1) return <Crown className="h-6 w-6 text-warning" aria-label="Puesto 1" />
  if (scored && position <= 3) return <Medal className={cn("h-6 w-6", position === 2 ? "text-muted-foreground" : "text-team-orange")} aria-label={`Puesto ${position}`} />
  return <span className="text-lg font-bold text-muted-foreground">#{position}</span>
}

/** "▲ 2" o "▼ 1", unos segundos después del cambio. */
function PlaceChange({ move, large }: { move?: Move; large: boolean }) {
  if (!move?.places) return null
  const up = move.places > 0, count = Math.abs(move.places)
  return (
    <span className={cn("whitespace-nowrap rounded-full px-1.5 font-bold leading-snug tabular-nums", large ? "text-base" : "text-xs", up ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground")}>
      <span aria-hidden="true">{up ? "▲" : "▼"} {count}</span>
      <span className="sr-only">{up ? "Subió" : "Bajó"} {count} {count === 1 ? "puesto" : "puestos"}</span>
    </span>
  )
}

export default function RankingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idCom } = use(params)
  const router = useRouter()
  const { currentUser } = useAuth()
  const isAdmin = currentUser?.is_admin === true

  const [ranking, setRanking] = useState<Rank[]>([])
  // De qué vista son las filas: tras alternar, las anteriores siguen hasta que llegan las nuevas.
  const [view, setView] = useState("")
  const [competition, setCompetition] = useState<RankingCompetition>()
  const [error, setError] = useState("")
  const [showReal, setShowReal] = useState(false) // solo admin, durante el congelamiento
  const [showAchievements, setShowAchievements] = useState(true)
  const [presentationMode, setPresentationMode] = useState(false)
  const [ceremony, setCeremony] = useState(false)
  const [timeLeft, setTimeLeft] = useState<string | null>(null)

  // La premiación solo se presenta a quien estaba mirando cuando se supo el resultado.
  const waitingResult = useRef(false)
  const loadId = useRef(0)
  const load = useCallback(async () => {
    const id = ++loadId.current
    try {
      const data = await apiRequest<{ ranking: Rank[]; competition: RankingCompetition }>(
        `/ranking/${idCom}${showReal ? "/real" : ""}`, { token: showReal }
      )
      if (id !== loadId.current) return
      setRanking(data.ranking)
      // Al conocerse el resultado, el orden definitivo aparece sin animarse.
      setView(`${showReal ? "real" : "public"}:${data.competition.winner ? "final" : "live"}`)
      setCompetition(data.competition)
      if (!showReal) {
        // En el mismo render que la tabla definitiva, para que no se vea antes.
        if (data.competition.winner && waitingResult.current) setCeremony(true)
        waitingResult.current = !data.competition.winner
      } else if (data.competition.winner) waitingResult.current = false // ya lo vio aquí
      setError("")
    } catch (err) {
      if (id === loadId.current) setError(err instanceof Error ? err.message : "No se pudo cargar el ranking")
    }
  }, [idCom, showReal])

  const refreshSoon = useRefreshSoon(load)
  useEffect(() => { load() }, [load])
  usePolling(load)
  useCompetitionSocket(idCom, (msg) => {
    // El proyector no espera su turno: iría después que los celulares del salón.
    if (presentationMode && ["game_over", "results_revealed"].includes(msg.event)) load()
    else if (["new_submission", "game_over", "competition_ended", "results_revealed"].includes(msg.event)) refreshSoon()
  })

  const finished = competition?.status === "completed"
  const endTime = competition?.endTime
  useEffect(() => {
    if (!endTime || finished) return
    const end = new Date(endTime).getTime()
    const tick = () => setTimeLeft(formatHHMMSS((end - Date.now()) / 1000))
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [endTime, finished])

  const podium = competition?.winner ? competition.podium : []
  const { list, moves } = useRankingMoves(ranking, view)

  const stats = [
    { icon: Trophy, tone: "amber", label: "Equipos", value: competition?.teams },
    { icon: Target, tone: "blue", label: "Problemas resueltos", value: competition?.totalSolved },
    { icon: Clock, tone: "purple", label: finished ? "Estado" : "Tiempo restante", value: finished ? "Finalizado" : timeLeft ?? competition?.resTime },
  ]

  return (
    <div className={cn("bg-background", presentationMode ? "fixed inset-0 z-50 overflow-y-auto pb-20" : "min-h-screen")}>
      {!presentationMode && (
        <div className="border-b border-border">
          <div className="container mx-auto px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button variant="ghost" size="icon" aria-label="Volver" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold truncate">{competition?.title ?? "Ranking"}</h1>
              <p className="text-sm text-muted-foreground">Ranking en tiempo real</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (competition?.frozen || showReal) && (
                <Button variant="outline" size="sm" aria-pressed={showReal} onClick={() => setShowReal(v => !v)}>
                  {showReal ? "Ver el público" : "Ver el real"}
                </Button>
              )}
              <div className="flex items-center gap-2 px-1">
                <Switch id="show-achievements" checked={showAchievements} onCheckedChange={setShowAchievements} />
                <Label htmlFor="show-achievements">Logros</Label>
              </div>
              <Button variant="outline" size="sm" onClick={() => setPresentationMode(true)}>
                <Maximize className="h-4 w-4" />
                <span className="hidden sm:inline">Modo Presentación</span>
                <span className="sr-only sm:hidden">Modo Presentación</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className={cn("container mx-auto px-4 py-4 space-y-4", presentationMode && "max-w-none px-8 py-8")}>
        {presentationMode && <h1 className="text-3xl font-bold">{competition?.title}</h1>}

        {showReal && (
          <p role="status" className="rounded-lg border border-danger/30 bg-danger/10 text-danger px-4 py-2 text-sm font-medium">
            Marcador real, no público. No lo muestres en el proyector.
          </p>
        )}
        {competition?.frozen && !showReal && (
          <p role="status" className={cn("rounded-lg border border-accent/30 bg-accent/10 px-4 py-2", presentationMode ? "text-xl" : "text-sm")}>
            <span className="font-semibold">❄️ Ranking congelado</span>
            {competition.frozenAt && ` desde las ${formatBogota(competition.frozenAt, { hour: "2-digit", minute: "2-digit" })}`}
            {" · "}El resultado se revelará en la premiación.
          </p>
        )}
        {finished && !competition?.frozen && (competition?.resultsPending || !competition?.winner) && (
          <p role="status" className="rounded-lg border bg-muted px-4 py-2 text-sm">
            {competition?.resultsPending
              ? "Se están evaluando los últimos envíos. El resultado saldrá en un momento."
              : "La competencia terminó sin ganador."}
          </p>
        )}
        {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 text-danger px-4 py-2 text-sm">{error}</p>}

        {podium.length > 0 && <PodiumSection podium={podium} onReplay={() => setCeremony(true)} />}

        <dl className="grid gap-3 sm:grid-cols-3">
          {stats.map(({ icon: Icon, tone, label, value }) => (
            <div key={label} data-tone={tone} className="tone-card group grid grid-cols-[auto_1fr] items-center gap-x-3 rounded-xl border px-4 py-3">
              <span aria-hidden="true" className="tone-gradient row-span-2 grid h-11 w-11 place-items-center rounded-full shadow-md transition-transform duration-300 group-hover:scale-110"><Icon className="h-5 w-5" /></span>
              <dt className={cn("text-muted-foreground", presentationMode ? "text-lg" : "text-sm")}>{label}</dt>
              <dd className={cn("font-bold leading-tight tabular-nums", presentationMode ? "text-3xl" : "text-2xl")}>{value ?? "—"}</dd>
            </div>
          ))}
        </dl>

        <ol ref={list} data-testid="ranking" className="relative space-y-2">
          {ranking.map((team, index) => (
            <li key={team.id} data-row={team.id} className="relative">
              <Card className={cn("relative border-l-4 py-0 transition-transform duration-300 hover:scale-[1.01]", teamColor(team.color)?.row ?? "border-l-border")}>
                {/* Quien resolvió de último late, sin atenuar su texto. */}
                {team.isLastSolver && <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-pulse rounded-[inherit] shadow-lg shadow-accent/40 ring-2 ring-accent" />}
                <CardContent className={cn("px-3 py-3 sm:px-4", presentationMode && "py-5")}>
                  <div className="flex items-center gap-3">
                    <div className={cn("relative flex shrink-0 justify-center", presentationMode ? "w-12" : "w-10")}>
                      <Position position={index + 1} scored={team.points > 0} />
                      <span className="absolute top-full mt-0.5"><PlaceChange move={moves[team.id]} large={presentationMode} /></span>
                    </div>
                    <span className={cn("shrink-0 text-2xl", presentationMode && "text-4xl")}>{team.avatar}</span>
                    <div className="min-w-0 flex-1">
                      <h3 className={cn("font-semibold truncate", presentationMode && "text-2xl")}>{team.name}</h3>
                      <p className={cn("text-xs text-muted-foreground truncate", presentationMode && "text-base")}>
                        {team.solves} {team.solves === 1 ? "resuelto" : "resueltos"} · <span className="font-mono">{team.totalTime}</span>
                        {team.lastSolve && <span className="hidden sm:inline"> · último: {team.lastSolve}{team.lastSolveTime && <span title="Desde que quien lo resolvió abrió el problema"> (resuelto en {team.lastSolveTime})</span>}</span>}
                      </p>
                      {showAchievements && team.achievements.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {team.achievements.map(key => (
                            <Badge key={key} variant="outline" title={ACHIEVEMENTS[key]?.description}>
                              {ACHIEVEMENTS[key]?.icon} {ACHIEVEMENTS[key]?.name}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={cn("text-2xl font-bold tabular-nums text-accent", presentationMode && "text-4xl")}>{team.points}</p>
                      {/* En el mismo renglón que "puntos": la fila no cambia de tamaño. */}
                      <p className={cn("text-muted-foreground", presentationMode ? "text-base" : "text-xs")}>
                        {moves[team.id]?.points > 0 && <span className="mr-1.5 font-bold text-success">+{moves[team.id].points}</span>}puntos
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
        {competition && ranking.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">Aún no hay equipos inscritos.</p>
        )}

        {!presentationMode && showAchievements && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
            {Object.values(ACHIEVEMENTS).map(a => (
              <span key={a.name}>{a.icon} <span className="font-medium text-foreground">{a.name}:</span> {a.description}</span>
            ))}
          </div>
        )}
        {!presentationMode && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Zap className="h-4 w-4 animate-pulse text-warning" />Creado con pasión por <span className="font-semibold text-foreground">ComputerSociety⚙️</span> · Mao Suarez</p>
        )}
      </div>

      {presentationMode && (
        <div className="fixed bottom-0 inset-x-0 bg-background border-t border-border p-4 flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className={cn("h-2 w-2 rounded-full", finished ? "bg-muted-foreground" : "animate-pulse bg-success")} />
            {finished ? "Finalizado" : competition?.frozen ? "Congelado" : "En vivo"}
          </span>
          <Button variant="outline" size="sm" onClick={() => setPresentationMode(false)}>
            <Minimize className="h-4 w-4" />
            Salir del Modo Presentación
          </Button>
        </div>
      )}

      {ceremony && podium.length > 0 && <PodiumCeremony title={competition!.title} podium={podium} onDone={() => setCeremony(false)} />}
    </div>
  )
}
