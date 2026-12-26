"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react"
import { Code, Maximize, ZoomIn, ZoomOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { MazeConfig, MazeDoor, MazeNode, TeamMazeState } from "@/lib/types"
import { cn } from "@/lib/utils"

const MIN_ZOOM = 0.25
const MAX_ZOOM = 1.6
const COLUMN_WIDTH = 210
const ROW_SCALE = 7.1
const NODE_RADIUS = 28
const FAR = 20_000
const ZONES = ["Bosque", "Cuevas", "Ciudadela", "Cumbre"]
const ZONE_WIDTH = 100 / ZONES.length

const zoneOf = (x: number) => Math.max(0, Math.min(ZONES.length - 1, Math.floor(x / ZONE_WIDTH)))
const zoneColor = (zone: number) => `var(--zone-${zone + 1})`
const mix = (color: string, percent: number, base = "var(--card)") => `color-mix(in oklab, ${color} ${percent}%, ${base})`
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

type Point = { x: number; y: number }
type View = Point & { k: number; animated: boolean }

/** Punto de la curva de una puerta; t va de izquierda a derecha. */
function curve(a: Point, b: Point) {
  const [l, r] = a.x <= b.x ? [a, b] : [b, a]
  const mid = (l.x + r.x) / 2
  return {
    path: `M${l.x} ${l.y}C${mid} ${l.y} ${mid} ${r.y} ${r.x} ${r.y}`,
    at: (t: number): Point => {
      const u = 1 - t
      return {
        x: u ** 3 * l.x + 3 * u * t * mid + t ** 3 * r.x,
        y: (u ** 3 + 3 * u * u * t) * l.y + (3 * u * t * t + t ** 3) * r.y,
      }
    },
  }
}

interface MazeMapProps {
  config: MazeConfig
  teams?: TeamMazeState[]
  myTeamId?: string
  /** Vista previa del administrador: todo a la vista y sin jugar. */
  preview?: boolean
  busy?: boolean
  /** Cruza en orden puertas ya abiertas y, si se indica, abre una al llegar. */
  onTravel?: (moves: string[], unlock?: string) => void
  onEarnPoints?: () => void
  className?: string
}

export default function MazeMap({ config, teams = [], myTeamId = "", preview = false, busy = false, onTravel, onEarnPoints, className }: MazeMapProps) {
  const { nodes, doors, startNodeId, goalNodeId } = config
  const team = teams.find(t => t.teamId === myTeamId)
  const playing = !preview && !!team
  const current = team?.currentNodeId ?? startNodeId
  const points = team?.availablePoints ?? 0
  const opened = useMemo(() => new Set(team?.unlockedDoors ?? []), [team?.unlockedDoors])

  // La escala sale de las puertas del inicio, siempre visibles: si dependiera de
  // todo lo visible, el mapa saltaría con cada sala descubierta.
  const scaleX = useMemo(() => {
    const start = nodes.find(n => n.id === startNodeId)
    const gaps = doors.flatMap(d => {
      if (d.from_node !== startNodeId && d.to_node !== startNodeId) return []
      const other = nodes.find(n => n.id === (d.from_node === startNodeId ? d.to_node : d.from_node))
      return start && other ? [Math.abs(other.x - start.x)] : []
    })
    const gap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 10
    return clamp(COLUMN_WIDTH / Math.max(gap, 1), 11, 32)
  }, [nodes, doors, startNodeId])
  const at = useCallback((n: MazeNode): Point => ({ x: n.x * scaleX, y: n.y * ROW_SCALE }), [scaleX])
  const byId = useMemo(() => new Map(nodes.map(n => [n.id, n])), [nodes])

  const visited = useMemo(() => {
    const seen = new Set([startNodeId, current])
    for (const d of doors) if (opened.has(d.id)) seen.add(d.from_node).add(d.to_node)
    return seen
  }, [doors, opened, startNodeId, current])

  const isKnown = (id: string) => preview || visited.has(id)
  const nameOf = (id: string) => (isKnown(id) && byId.get(id)?.label) || (id === goalNodeId ? "Meta" : "Sin explorar")
  const touches = (d: MazeDoor, id: string) => d.from_node === id || d.to_node === id
  /** Sala visitada desde la que se abre la puerta; la actual si la toca. */
  const sideOf = (d: MazeDoor) =>
    touches(d, current) ? current : visited.has(d.from_node) ? d.from_node : visited.has(d.to_node) ? d.to_node : null

  /** Puertas abiertas que hay que cruzar para ir de la sala actual a `target`. */
  const routeTo = (target: string): string[] | null => {
    const from = new Map<string, { node: string; door: string } | null>([[current, null]])
    const queue = [current]
    for (const id of queue) {
      for (const d of doors) {
        if (!opened.has(d.id) || !touches(d, id)) continue
        const next = d.from_node === id ? d.to_node : d.from_node
        if (!from.has(next)) { from.set(next, { node: id, door: d.id }); queue.push(next) }
      }
    }
    if (!from.has(target)) return null
    const path: string[] = []
    for (let step = from.get(target); step; step = from.get(step.node)) path.unshift(step.door)
    return path
  }

  const [selected, setSelected] = useState<string | null>(null)
  const here = playing ? doors.filter(d => !opened.has(d.id) && touches(d, current)) : []
  const chosen = doors.find(d => d.id === selected && !opened.has(d.id) && sideOf(d) !== null)
  const cards = chosen && !here.includes(chosen) ? [...here, chosen] : here

  const openDoor = (d: MazeDoor) => {
    const side = sideOf(d)
    const path = side && routeTo(side)
    if (!path || busy || d.cost > points) return
    setSelected(null)
    onTravel?.(path, d.id)
  }
  const pickDoor = (d: MazeDoor) => {
    if (!playing || busy || opened.has(d.id) || sideOf(d) === null) return
    if (selected === d.id) openDoor(d)
    else setSelected(d.id)
  }
  const pickNode = (id: string) => {
    if (!playing || busy) return
    if (visited.has(id)) {
      const path = routeTo(id)
      if (path?.length) { setSelected(null); onTravel?.(path) }
      return
    }
    const cheapest = doors.filter(d => touches(d, id) && sideOf(d) !== null).sort((a, b) => a.cost - b.cost)[0]
    if (cheapest) pickDoor(cheapest)
  }

  // ── Cámara ──────────────────────────────────────────────────────────────
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1, animated: false })
  const bounds = useMemo(() => {
    const all = nodes.map(at)
    if (!all.length) return { x0: 0, x1: 0, y0: 0, y1: 0 }
    const xs = all.map(p => p.x), ys = all.map(p => p.y)
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
  }, [nodes, at])
  // Espacio que ocupan los paneles sobre el mapa.
  const pad = useMemo(() => (preview ? { top: 30, bottom: 30 } : { top: 80, bottom: 130 }), [preview])

  /** El centro de la vista no sale de lo explorado: no se puede perder el mapa. */
  const settle = useCallback((x: number, y: number, k: number, animated: boolean): View => {
    const cx = size.w / 2, cy = pad.top + (size.h - pad.top - pad.bottom) / 2
    return { x: clamp(x, cx - bounds.x1 * k, cx - bounds.x0 * k), y: clamp(y, cy - bounds.y1 * k, cy - bounds.y0 * k), k, animated }
  }, [size, bounds, pad])

  const showAll = useCallback((animated = true) => {
    const h = size.h - pad.top - pad.bottom
    const k = clamp(Math.min(size.w / (bounds.x1 - bounds.x0 + 160), h / (bounds.y1 - bounds.y0 + 130)), MIN_ZOOM, 1.1)
    setView(settle((size.w - (bounds.x0 + bounds.x1) * k) / 2, pad.top + (h - (bounds.y0 + bounds.y1) * k) / 2, k, animated))
  }, [size, bounds, pad, settle])

  const focusCurrent = useCallback((animated = true) => {
    const node = byId.get(current)
    if (!node) return
    const p = at(node), h = size.h - pad.top - pad.bottom
    // Se aleja lo justo para que quepan las puertas de esta sala.
    const reach = doors.filter(d => d.from_node === current || d.to_node === current).flatMap(d => {
      const other = byId.get(d.from_node === current ? d.to_node : d.from_node)
      return other ? [at(other)] : []
    })
    const dx = Math.max(1, ...reach.map(q => Math.abs(q.x - p.x))), dy = Math.max(1, ...reach.map(q => Math.abs(q.y - p.y)))
    const k = clamp(Math.min(1, (h / 2 - 55) / dy, (size.w / 2 - 50) / dx), MIN_ZOOM, 1)
    setView(settle(size.w * 0.45 - p.x * k, pad.top + h / 2 - p.y * k, k, animated))
  }, [byId, current, at, size, pad, doors, settle])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Solo se recentra al cambiar de sala, de tamaño o de laberinto; no con cada refresco.
  const reset = useRef<(animated: boolean) => void>(() => {})
  // En un callejón sin salida interesan las puertas pendientes, que están en otra parte.
  const deadEnd = playing && !busy && here.length === 0 && current !== goalNodeId
  reset.current = preview || deadEnd ? showAll : focusCurrent
  const placed = useRef(false)
  const layoutKey = preview ? `${nodes[0]?.id}:${nodes.length}:${bounds.x1}` : `${current}:${deadEnd}`
  useEffect(() => {
    if (!size.w) return
    reset.current(placed.current)
    placed.current = true
  }, [layoutKey, size])

  const zoom = useCallback((factor: number, px?: number, py?: number) => {
    setView(v => {
      const k = clamp(v.k * factor, MIN_ZOOM, MAX_ZOOM), q = k / v.k
      const fx = px ?? size.w / 2, fy = py ?? size.h / 2
      return settle(fx - (fx - v.x) * q, fy - (fy - v.y) * q, k, px === undefined)
    })
  }, [size, settle])
  // React registra onWheel como pasivo: solo un listener nativo evita que se desplace la página.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest("[data-hud]")) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [zoom])

  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null)
  const dragged = useRef(false)
  const onPointerDown = (e: PointerEvent) => {
    drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y, moved: false }
    dragged.current = false
  }
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.px, dy = e.clientY - d.py
    if (!d.moved && Math.hypot(dx, dy) < 5) return
    // Se captura al empezar a arrastrar, no antes: si no, los clics no llegan a las puertas.
    if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId)
    d.moved = dragged.current = true
    setView(v => settle(d.x + dx, d.y + dy, v.k, false))
  }
  const endDrag = () => { drag.current = null }
  /** Un arrastre termina en clic sobre lo que quede debajo: ese clic no cuenta. */
  const click = (action: () => void) => () => { if (!dragged.current) action() }

  // Teclas 1-9 eligen puerta y Enter confirma, salvo si se escribe o hay una ventana abierta.
  const onKey = useRef<(e: globalThis.KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    if (!playing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[role=dialog]")) return
    const target = e.target as Element
    if (target.closest?.("input, textarea, select") || (e.key === "Enter" && target.closest?.("button, a, [role=button], [role=tab]"))) return
    const card = cards[Number(e.key) - 1]
    if (card) pickDoor(card)
    else if (e.key === "Enter" && chosen) openDoor(chosen)
  }
  useEffect(() => {
    const listener = (e: globalThis.KeyboardEvent) => onKey.current(e)
    window.addEventListener("keydown", listener)
    return () => window.removeEventListener("keydown", listener)
  }, [])

  const asButton = (label: string, action: () => void) => ({
    role: "button", tabIndex: 0, "aria-label": label, onClick: click(action),
    onKeyDown: (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); action() } },
  })

  // ── Dibujo ──────────────────────────────────────────────────────────────
  const degree = new Map<string, number>()
  for (const d of doors) for (const id of [d.from_node, d.to_node]) degree.set(id, (degree.get(id) ?? 0) + 1)
  const lines = doors.flatMap(d => {
    const a = byId.get(d.from_node), b = byId.get(d.to_node)
    if (!a || !b) return []
    const shape = curve(at(a), at(b))
    const [left, right] = a.x <= b.x ? [a.id, b.id] : [b.id, a.id]
    // El precio se acerca al extremo menos concurrido, donde las curvas ya se separaron.
    const lean = degree.get(left)! - degree.get(right)!
    const price = shape.at(lean > 1 ? 0.7 : lean < -1 ? 0.3 : 0.5)
    return [{ door: d, path: shape.path, price, isOpen: opened.has(d.id), isChosen: chosen?.id === d.id, reachable: preview || (touches(d, current) && d.cost <= points) }]
  })
  const lastZone = nodes.length ? Math.max(...nodes.map(n => zoneOf(n.x))) : 0
  const firstZone = nodes.length ? Math.min(...nodes.map(n => zoneOf(n.x))) : 0
  const me = byId.get(current)
  const motion: CSSProperties = { transition: view.animated ? "transform 550ms cubic-bezier(.3,.7,.2,1)" : "none" }
  const label = { textAnchor: "middle", fill: "var(--foreground)" } as const

  return (
    <div ref={box} data-testid="maze-map" className={cn("relative overflow-hidden rounded-xl border bg-background select-none", className)}>
      <svg
        className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing"
        role="group" aria-label="Mapa del laberinto"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
      >
        <g style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, ...motion }}>
          {/* La primera y la última zona visibles se extienden sin límite: nunca queda fondo vacío. */}
          {ZONES.map((name, z) => {
            if (z < firstZone || z > lastZone) return null
            const x0 = z === firstZone ? -FAR : z * ZONE_WIDTH * scaleX
            const x1 = z === lastZone ? FAR : (z + 1) * ZONE_WIDTH * scaleX
            return (
              <g key={name}>
                <rect data-zone={name} x={x0} y={-FAR} width={x1 - x0} height={2 * FAR} fill={mix(zoneColor(z), 13, "var(--background)")} />
                <text x={Math.max(z * ZONE_WIDTH * scaleX + 24, bounds.x0 - 20)} y={bounds.y0 - 62} fontSize={42} fontWeight={800} fill={zoneColor(z)} opacity={0.4} aria-hidden>{name}</text>
              </g>
            )
          })}

          {lines.map(({ door, path, isOpen, isChosen, reachable }) => (
            <path
              key={door.id} d={path} fill="none" strokeLinecap="round"
              className={isOpen ? "maze-open" : undefined} pathLength={isOpen ? 1 : undefined}
              stroke={isOpen ? "var(--success)" : isChosen || reachable ? "var(--warning)" : "var(--muted-foreground)"}
              strokeWidth={isOpen ? 9 : isChosen ? 7 : 4}
              strokeDasharray={isOpen ? undefined : "2 12"} opacity={isOpen || isChosen || reachable ? 1 : 0.55}
            />
          ))}

          {nodes.map(n => {
            const p = at(n), known = isKnown(n.id), goal = n.id === goalNodeId, color = zoneColor(zoneOf(n.x))
            const rivals = visited.has(n.id) ? teams.filter(t => t.currentNodeId === n.id && t.teamId !== myTeamId) : []
            return (
              <g key={n.id} data-node={n.id} className={playing ? "maze-new cursor-pointer" : "maze-new"} {...(playing ? asButton(`${nameOf(n.id)}${n.id === current ? ", estás aquí" : visited.has(n.id) ? ", ir" : ""}`, () => pickNode(n.id)) : {})}>
                <circle
                  cx={p.x} cy={p.y} r={goal ? 36 : NODE_RADIUS} strokeWidth={3.5}
                  fill={goal ? mix("var(--warning)", 30) : known ? mix(color, 42) : "var(--card)"}
                  stroke={goal ? "var(--warning)" : known ? color : "var(--muted-foreground)"}
                  strokeDasharray={known || goal ? undefined : "6 6"}
                />
                {(goal || !known || (preview && n.id === startNodeId)) && (
                  <text x={p.x} y={p.y + (goal ? 11 : 9)} fontSize={goal ? 32 : 25} fontWeight={700} {...label}>{goal ? "🏆" : known ? "🚀" : "?"}</text>
                )}
                {(known || goal) && <text x={p.x} y={p.y + (n.id === current && playing ? 60 : 54)} fontSize={16} fontWeight={600} {...label}>{nameOf(n.id)}</text>}
                {rivals.length > 0 && (
                  <text x={p.x} y={p.y - 40} fontSize={20} {...label}>
                    <title>{rivals.map(t => t.teamName).join(", ")}</title>
                    {rivals.slice(0, 3).map(t => t.avatar || "👥").join("")}{rivals.length > 3 ? ` +${rivals.length - 3}` : ""}
                  </text>
                )}
              </g>
            )
          })}

          {lines.filter(l => !l.isOpen).map(({ door, price, isChosen, reachable }) => {
            const active = playing && sideOf(door) !== null
            const tone = isChosen || reachable ? "var(--warning)" : "var(--muted-foreground)"
            const width = Math.max(56, String(door.cost).length * 11 + 24)
            return (
              <g key={door.id} data-door={door.id} className={active ? "maze-new cursor-pointer" : "maze-new"} {...(active ? asButton(`Puerta de ${door.cost} puntos en ${nameOf(sideOf(door)!)}`, () => pickDoor(door)) : {})}>
                <rect x={price.x - width / 2} y={price.y - 17} width={width} height={34} rx={9} strokeWidth={2.5} stroke={tone} fill={isChosen ? tone : "var(--card)"} />
                <text x={price.x} y={price.y + 6} textAnchor="middle" fontSize={17} fontWeight={700} className="font-mono" fill={isChosen ? "var(--warning-foreground)" : tone}>{door.cost}</text>
              </g>
            )
          })}

          {playing && me && (
            <g className="pointer-events-none" style={{ transform: `translate(${at(me).x}px, ${at(me).y}px)`, transition: "transform 380ms cubic-bezier(.3,.7,.2,1)" }}>
              <circle r={34} fill="var(--brand-from)" stroke="var(--foreground)" strokeWidth={4} />
              <text y={11} fontSize={31} textAnchor="middle">{team.avatar || "🚀"}</text>
            </g>
          )}
        </g>
      </svg>

      {playing && (
        <div data-hud className="absolute left-3 top-3 flex items-center gap-4 rounded-xl border bg-card/95 px-4 py-2.5">
          <div>
            <p className="text-xs text-muted-foreground">Puntos para abrir puertas</p>
            <p data-testid="maze-points" className="font-mono text-3xl font-bold leading-none tabular-nums text-warning">{points}</p>
          </div>
          {onEarnPoints && (
            <Button className="brand-gradient" onClick={onEarnPoints}><Code className="h-4 w-4" />Ganar puntos</Button>
          )}
        </div>
      )}

      <div data-hud className="absolute right-3 top-3 flex gap-1">
        {([["Acercar", ZoomIn, () => zoom(1.3)], ["Alejar", ZoomOut, () => zoom(1 / 1.3)], ["Ver todo", Maximize, () => showAll()]] as const).map(([name, Icon, action]) => (
          <Button key={name} type="button" size="icon" variant="outline" className="bg-card/95" aria-label={name} title={name} onClick={action}><Icon className="h-4 w-4" /></Button>
        ))}
      </div>

      {playing && (
        <div data-hud className="absolute inset-x-3 bottom-3 flex items-stretch gap-3">
          <div className="flex min-h-24 min-w-0 flex-1 items-center gap-3 overflow-x-auto rounded-xl border bg-card/95 p-3">
            <div className="w-28 shrink-0">
              <p className="text-xs text-muted-foreground">Estás en</p>
              <p className="font-bold leading-tight">{nameOf(current)}</p>
              <p className="text-xs text-muted-foreground">{visited.size} {visited.size === 1 ? "sala" : "salas"}</p>
            </div>
            {cards.map((d, i) => {
              const missing = d.cost - points, isChosen = chosen?.id === d.id, far = !touches(d, current)
              const ready = isChosen && missing <= 0
              return (
                <button
                  key={d.id} type="button" data-card={d.id} disabled={busy} onClick={() => pickDoor(d)}
                  className={cn(
                    "flex min-w-44 max-w-60 flex-1 flex-col gap-0.5 rounded-lg border-2 px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                    ready ? "border-warning bg-warning text-warning-foreground" : isChosen ? "border-warning bg-muted" : "border-border bg-muted hover:border-warning",
                  )}
                >
                  <span className="flex items-baseline justify-between gap-2 text-sm font-bold">
                    <span className="truncate">{ready ? (far ? "Ir y abrir" : "Abrir puerta") : far ? `Desde ${nameOf(sideOf(d)!)}` : d.label || `Puerta ${i + 1}`}</span>
                    <span className={cn("font-mono text-xl tabular-nums", !ready && (missing > 0 ? "text-muted-foreground" : "text-warning"))}>{d.cost}</span>
                  </span>
                  <span className={cn("text-xs", !ready && "text-muted-foreground")}>
                    {missing > 0 ? `Te faltan ${missing} puntos` : ready ? `Te quedarán ${-missing}` : i < 9 ? `Tecla ${i + 1}` : "Elegir"}
                  </span>
                </button>
              )
            })}
            {cards.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {current === goalNodeId
                  ? <span className="font-semibold text-warning">🏆 ¡Tu equipo llegó a la meta!</span>
                  : "No quedan puertas aquí. Elige cualquier puerta con precio y tu equipo irá hasta ella."}
              </p>
            )}
          </div>
          <button type="button" onClick={() => showAll()} aria-label="Ver todo lo explorado" className="hidden w-56 shrink-0 rounded-xl border bg-card/95 p-1.5 md:block">
            <svg className="h-full max-h-24 w-full" viewBox={`${bounds.x0 - 60} ${bounds.y0 - 60} ${bounds.x1 - bounds.x0 + 120} ${bounds.y1 - bounds.y0 + 120}`} aria-hidden>
              {lines.filter(l => l.isOpen).map(l => <path key={l.door.id} d={l.path} fill="none" stroke="var(--success)" strokeWidth={14} />)}
              {nodes.map(n => <circle key={n.id} cx={at(n).x} cy={at(n).y} r={n.id === current ? 42 : 22} fill={n.id === current ? "var(--foreground)" : n.id === goalNodeId ? "var(--warning)" : visited.has(n.id) ? "var(--success)" : "var(--muted-foreground)"} />)}
              {view.k > 0 && <rect x={-view.x / view.k} y={-view.y / view.k} width={size.w / view.k} height={size.h / view.k} fill="none" stroke="var(--accent)" strokeWidth={12} />}
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}
