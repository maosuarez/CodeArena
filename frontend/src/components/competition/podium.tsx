"use client"

import { useEffect, useRef, useState } from "react"
import { Flag, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ArenaMaze } from "@/components/home/maze-art"
import { Confetti } from "@/components/competition/confetti"
import type { PodiumEntry } from "@/lib/types"
import { cn } from "@/lib/utils"

const TEAM_VARS = ["blue", "green", "red", "purple", "orange", "pink"]
const colorOf = (color: string) => (TEAM_VARS.includes(color) ? `var(--team-${color})` : "var(--accent)")
/** El ganador va al centro. */
const SLOTS = ["order-2", "order-1", "order-3"]
const STEPS = ["h-32 sm:h-40", "h-22 sm:h-28", "h-14 sm:h-18"]
/** A pantalla completa los escalones crecen con la altura disponible. */
const STAGE_STEPS = ["h-[34dvh]", "h-[24dvh]", "h-[15dvh]"]

/** Los puestos del podio. `shown` cuenta cuántos se ven ya, del último al primero. */
export function PodiumSteps({ podium, myTeamId, shown = podium.length, large = false }: {
  podium: PodiumEntry[]
  myTeamId?: string
  shown?: number
  large?: boolean
}) {
  return (
    <ol className={cn("mx-auto flex w-full items-end justify-center gap-2 sm:gap-4", large ? "max-w-5xl" : "max-w-3xl")}>
      {podium.map((p, i) => {
        const visible = podium.length - i <= shown, mine = p.teamId === myTeamId
        return (
          <li key={p.teamId} data-place={i + 1} data-shown={visible} style={{ "--team": colorOf(p.color) } as React.CSSProperties} className={cn("flex min-w-0 max-w-72 flex-1 flex-col items-center text-center", SLOTS[i])}>
            {visible && (
              <div className="podium-rise flex w-full flex-col items-center gap-1 pb-3">
                <span aria-hidden="true" className={cn(
                  "podium-avatar grid place-items-center rounded-full border-4", large ? "h-20 w-20 text-4xl sm:h-32 sm:w-32 sm:text-6xl" : "h-16 w-16 text-3xl sm:h-20 sm:w-20 sm:text-4xl",
                )}>{p.avatar || "👥"}</span>
                <span className={cn("mt-1 line-clamp-2 w-full text-balance break-words font-bold leading-tight", large ? "text-lg sm:text-3xl" : "text-base sm:text-xl")}>{p.teamName}</span>
                {mine && <span className="rounded-full border border-accent bg-card px-2.5 py-0.5 text-xs font-semibold text-accent">Tu equipo</span>}
                <span className={cn("flex items-baseline gap-1.5 font-mono font-bold tabular-nums text-accent", large ? "text-xl sm:text-3xl" : "text-lg sm:text-2xl")}>{p.points}<span className="font-sans text-sm font-medium text-muted-foreground">pts</span></span>
                <span className="text-xs font-medium text-muted-foreground sm:text-sm">{p.byMaze ? "🏁 Llegó a la meta" : "⭐ Por puntos"}</span>
              </div>
            )}
            <div className={cn("podium-step grid w-full place-items-start justify-center rounded-t-xl border border-b-0 pt-2 font-black", large ? "text-5xl sm:text-7xl" : "text-4xl sm:text-5xl", (large ? STAGE_STEPS : STEPS)[i], visible && i === 0 && "gold-gradient")}>{i + 1}</div>
          </li>
        )
      })}
    </ol>
  )
}

/** Podio dentro de la página, sin tapar lo demás. */
export function PodiumSection({ podium, myTeamId, finalPlace, onReplay }: {
  podium: PodiumEntry[]
  myTeamId?: string
  finalPlace?: number | null
  onReplay: () => void
}) {
  return (
    <section aria-label="Podio final" className="arena relative overflow-hidden rounded-2xl border px-4 pt-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-2xl font-bold"><Flag className="h-6 w-6 text-warning" />Podio final</h2>
        <Button variant="outline" size="sm" className="bg-card" onClick={onReplay}><RotateCcw className="h-4 w-4" />Repetir premiación</Button>
      </div>
      <PodiumSteps podium={podium} myTeamId={myTeamId} />
      {!!finalPlace && finalPlace > podium.length && (
        <p className="-mx-4 border-t bg-card px-4 py-3 text-center font-medium">Su equipo terminó en el puesto {finalPlace}</p>
      )}
    </section>
  )
}

/** Espera antes de cada puesto; la última, antes del ganador, es la más larga. */
const PAUSE_MS = 1900, SUSPENSE_MS = 2800, HOLD_MS = 2400

/** Premiación a pantalla completa: del último puesto al primero. Opaca, para que
 *  la tabla de debajo no adelante quién ganó. */
export function PodiumCeremony({ title, podium, myTeamId, onDone }: {
  title: string
  podium: PodiumEntry[]
  myTeamId?: string
  onDone: () => void
}) {
  const [shown, setShown] = useState(0)
  const skip = useRef<HTMLButtonElement>(null)
  const done = useRef(onDone)
  done.current = onDone
  const total = podium.length, finished = shown >= total

  useEffect(() => {
    const timer = setTimeout(
      () => (finished ? done.current() : setShown(n => n + 1)),
      finished ? HOLD_MS : shown === total - 1 ? SUSPENSE_MS : PAUSE_MS,
    )
    return () => clearTimeout(timer)
  }, [shown, finished, total])

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow
    skip.current?.focus()
    document.body.style.overflow = "hidden"
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") done.current()
      if (e.key === "Tab") { e.preventDefault(); skip.current?.focus() }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = overflow
      before?.focus?.()
    }
  }, [])

  return (
    <div role="dialog" aria-modal="true" aria-label="Premiación" className="arena podium-stage fixed inset-0 z-[70] flex flex-col overflow-hidden border-0">
      <ArenaMaze />
      {finished && <Confetti count={110} />}
      <div className="relative px-4 pt-8 text-center sm:pt-12">
        <p className="truncate text-lg font-medium text-muted-foreground sm:text-2xl">{title}</p>
        <h2 className="text-balance text-4xl font-bold sm:text-6xl">{finished ? "¡Tenemos ganador!" : "La premiación"}</h2>
      </div>
      <div aria-live="polite" className="relative mt-auto px-3 sm:px-8">
        <PodiumSteps podium={podium} myTeamId={myTeamId} shown={shown} large />
      </div>
      <Button ref={skip} variant="outline" className="absolute bottom-4 right-4 bg-card" onClick={onDone}>{finished ? "Continuar" : "Omitir"}</Button>
    </div>
  )
}
