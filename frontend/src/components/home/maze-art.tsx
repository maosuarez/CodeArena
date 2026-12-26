import { useMemo } from "react"
import { CELL, hashOf, miniMaze } from "@/lib/mini-maze"
import { cn } from "@/lib/utils"

/** Color propio de una competencia en vivo, de los tokens de zona del laberinto.
 *  Sin el azul (zona 2), que identifica a las próximas. */
export const zoneOf = (id: string) => `var(--zone-${[1, 3, 4][hashOf(id) % 3]})`

/** Laberinto propio de una competencia. Hereda el color de `--zone`. En vivo lo
 *  recorre una luz; si es próxima, está quieto. */
export function MazeArt({ id, live, cols = 24, rows = 6, className }: {
  id: string
  live: boolean
  cols?: number
  rows?: number
  className?: string
}) {
  const maze = useMemo(() => miniMaze(id, cols, rows), [id, cols, rows])
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${cols * CELL} ${rows * CELL}`}
      preserveAspectRatio="xMaxYMid slice"
      className={cn("pointer-events-none absolute inset-0 h-full w-full fill-none stroke-(--zone)", className)}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {live ? (
        <>
          <path d={maze.walls} strokeWidth={1.5} opacity={0.32} />
          <path d={maze.route} strokeWidth={3} opacity={0.14} />
          <path d={maze.route} pathLength={1} strokeWidth={9} opacity={0.3} className="maze-light" />
          <path d={maze.route} pathLength={1} strokeWidth={3.5} className="maze-light" />
          <circle cx={maze.exit.x} cy={maze.exit.y} r={5} className="maze-exit fill-(--zone) stroke-none" />
        </>
      ) : <path d={maze.walls} strokeWidth={1.5} opacity={0.4} />}
    </svg>
  )
}

const COLS = 29, ROWS = 13
const LIGHTS: { from: [number, number]; to: [number, number]; color: string; /** Dónde empieza el tramo, de 0 a 1. */ at: number }[] = [
  { from: [0, 0], to: [COLS - 1, ROWS - 1], color: "var(--team-blue)", at: 0.86 },
  { from: [COLS - 1, 0], to: [0, ROWS - 1], color: "var(--team-pink)", at: 0.88 },
  { from: [0, 6], to: [COLS - 1, 6], color: "var(--team-green)", at: 0.8 },
  { from: [COLS - 8, ROWS - 1], to: [6, 0], color: "var(--team-orange)", at: 0.84 },
  { from: [COLS - 1, 2], to: [0, 9], color: "var(--team-purple)", at: 0.03 },
]

/** Fondo de la bienvenida: un laberinto quieto con tramos de colores, que se
 *  desvanece en el centro para no competir con el texto. */
export function ArenaMaze() {
  const maze = useMemo(() => miniMaze("codearena", COLS, ROWS), [])
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${COLS * CELL} ${ROWS * CELL}`}
      preserveAspectRatio="xMidYMid slice"
      className="arena-maze pointer-events-none absolute inset-0 h-full w-full fill-none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={maze.walls} strokeWidth={1.2} className="stroke-team-purple" opacity={0.45} />
      {LIGHTS.map(({ from, to, color, at }, i) => [7, 2.5].map(width => (
        <path
          key={`${i}-${width}`}
          d={maze.between(from, to)}
          pathLength={1}
          stroke={color}
          strokeWidth={width}
          opacity={width > 5 ? 0.35 : 1}
          strokeDasharray="0.09 1.3"
          strokeDashoffset={-at}
        />
      )))}
    </svg>
  )
}
