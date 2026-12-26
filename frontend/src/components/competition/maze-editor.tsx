"use client"

import { useState, useRef, useCallback, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"
import { apiRequest } from "@/lib/api"
import { MazeNode, MazeDoor, TeamMazeState } from "@/lib/types"
import MazeMap from "@/components/competition/maze-map"
import { cheapestRoute, generateMaze, type MazeDifficulty, type MazeSize } from "@/lib/maze-generator"
import {
  MousePointer2,
  GitBranch,
  Move,
  Trash2,
  Save,
  Flag,
  Trophy,
  RotateCcw,
  Upload,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize,
  Wand2,
  Copy,
} from "lucide-react"

type Mode = "node" | "door" | "move" | "delete"

// Pan/zoom bounds — same interaction as the participant maze view, wider range so
// dense graphs can actually be spread out on screen.
const MIN_SCALE = 0.4
const MAX_SCALE = 8
const SIZES: { value: MazeSize; name: string; hint: string }[] = [
  { value: "short", name: "Corto", hint: "unas 12 salas" },
  { value: "medium", name: "Medio", hint: "unas 25 salas" },
  { value: "long", name: "Largo", hint: "unas 40 salas" },
]
const DIFFICULTIES: { value: MazeDifficulty; name: string; hint: string }[] = [
  { value: "easy", name: "Fácil", hint: "llegar cuesta el 40 % de los puntos" },
  { value: "medium", name: "Media", hint: "llegar cuesta el 60 % y hay más caminos sin salida" },
  { value: "hard", name: "Difícil", hint: "llegar cuesta el 80 % y casi no hay margen de error" },
]

function Choice<T extends string>({ title, options, value, onChange }: {
  title: string; options: { value: T; name: string; hint: string }[]; value: T; onChange: (value: T) => void
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{title}</legend>
      <div className="flex gap-1.5">
        {options.map(o => (
          <Button key={o.value} type="button" size="sm" variant={value === o.value ? "default" : "outline"} aria-pressed={value === o.value} onClick={() => onChange(o.value)}
            className={value === o.value ? "bg-accent text-accent-foreground hover:bg-accent/90" : ""}>
            {o.name}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{options.find(o => o.value === value)?.hint}</p>
    </fieldset>
  )
}

/** Prompt de ejemplo para generar un laberinto con una herramienta de IA.
 * Se muestra en el panel de importación y puede copiarse tal cual. */
const AI_PROMPT_TEMPLATE = `Genera un laberinto tipo "frog war" (grafo de nodos conectados por puertas con un costo en puntos) y devuélvelo SOLO como JSON válido, sin texto adicional ni bloques de código, con este formato exacto:

{
  "nodes": [
    { "label": "A", "x": 10, "y": 50 }
  ],
  "doors": [
    { "from": "A", "to": "B", "cost": 15, "label": "" }
  ],
  "start": "A",
  "goal": "Z",
  "fogOfWar": true,
  "hiddenGoal": true
}

Reglas:
- "x" e "y" van de 0 a 100 (posición en el lienzo). Reparte los nodos para que no se solapen.
- "hiddenGoal" (opcional, solo con "fogOfWar": true): la meta no se revela hasta que un equipo llega a ella.
- Cada "label" es único y corto (1-4 caracteres).
- "from"/"to" referencian labels existentes. No repitas la misma puerta (tampoco en sentido inverso).
- "cost" es un entero >= 1 (puntos que cuesta abrir esa puerta).
- "start" y "goal" son labels existentes y distintos, con al menos un camino entre ellos.

Parámetros de este laberinto:
- Cantidad de nodos: <N>
- Suma total del costo de TODAS las puertas: <= <PUNTOS_TOTALES> (puntos obtenibles resolviendo todos los retos de la competencia; en el peor caso un equipo abre todas las puertas)
- Complejidad deseada: <baja | media | alta>  (baja = casi lineal, pocas bifurcaciones; alta = varios ciclos, caminos alternativos y callejones sin salida)
- Longitud aproximada del camino óptimo (nodos): <opcional>
- Callejones sin salida: <cantidad aproximada>
`

/** Normaliza un JSON importado (formato "amigable" con labels, o el formato
 * nativo con ids) a la forma que usa el editor. Lanza Error con mensaje
 * legible si algo no cuadra. */
function parseImportedMaze(raw: unknown): {
  nodes: MazeNode[]
  doors: MazeDoor[]
  startNodeId: string
  goalNodeId: string
  fogOfWar: boolean
  hiddenGoal: boolean
} {
  if (!raw || typeof raw !== "object") throw new Error("El JSON debe ser un objeto")
  const r = raw as Record<string, unknown>
  const rawNodes = r.nodes
  const rawDoors = r.doors
  if (!Array.isArray(rawNodes) || rawNodes.length < 2) throw new Error("Se necesitan al menos 2 nodos")
  if (!Array.isArray(rawDoors) || rawDoors.length === 0) throw new Error("Se necesita al menos una puerta")

  const clamp = (v: unknown) => Math.max(4, Math.min(96, Math.round(Number(v))))
  const labelToId = new Map<string, string>()
  const nodes: MazeNode[] = rawNodes.map((raw, i) => {
    const n = (raw ?? {}) as Record<string, unknown>
    const hasId = typeof n.id === "string" && n.id.length > 0
    const label = String(n.label ?? n.id ?? `N${i}`).slice(0, 20)
    if (n.x == null || n.y == null || Number.isNaN(Number(n.x)) || Number.isNaN(Number(n.y))) {
      throw new Error(`El nodo "${label}" no tiene coordenadas x/y válidas`)
    }
    const id = hasId ? (n.id as string) : crypto.randomUUID()
    // In the friendly format labels are the reference key for doors/start/goal,
    // so they must be unique. The native format references nodes by id, so a
    // duplicate label there is harmless.
    if (!hasId && labelToId.has(label)) throw new Error(`Label de nodo duplicado: "${label}"`)
    if (!labelToId.has(label)) labelToId.set(label, id)
    return { id, label, x: clamp(n.x), y: clamp(n.y) }
  })

  const resolve = (ref: unknown, ctx: string): string => {
    const s = String(ref)
    if (labelToId.has(s)) return labelToId.get(s)!
    const byId = nodes.find(nd => nd.id === s)
    if (byId) return byId.id
    throw new Error(`${ctx} referencia un nodo inexistente: "${s}"`)
  }

  const seen = new Set<string>()
  const doors: MazeDoor[] = rawDoors.map(raw => {
    const d = (raw ?? {}) as Record<string, unknown>
    const from = resolve(d.from_node ?? d.from, "Una puerta")
    const to = resolve(d.to_node ?? d.to, "Una puerta")
    if (from === to) throw new Error("Una puerta conecta un nodo consigo mismo")
    const key = [from, to].sort().join("|")
    if (seen.has(key)) throw new Error("Hay puertas duplicadas entre los mismos nodos")
    seen.add(key)
    const cost = parseInt(String(d.cost), 10)
    return {
      id: crypto.randomUUID(),
      from_node: from,
      to_node: to,
      cost: Number.isFinite(cost) && cost > 0 ? cost : 10,
      label: String(d.label ?? ""),
    }
  })

  const startRef = r.startNodeId ?? r.start
  const goalRef = r.goalNodeId ?? r.goal
  if (startRef == null || goalRef == null) throw new Error("Falta 'start' o 'goal'")
  const startNodeId = resolve(startRef, "'start'")
  const goalNodeId = resolve(goalRef, "'goal'")
  if (startNodeId === goalNodeId) throw new Error("'start' y 'goal' deben ser nodos distintos")

  return { nodes, doors, startNodeId, goalNodeId, fogOfWar: Boolean(r.fogOfWar), hiddenGoal: Boolean(r.hiddenGoal) }
}

interface MazeEditorProps {
  competitionId: string
  onSaved?: () => void
  /** Puntos garantizados a un equipo que resuelva todos los problemas. Solo orienta: al
   * guardar, el servidor avisa si no alcanzan para la ruta más barata a la meta. */
  maxTotalCost?: number
}

export default function MazeEditor({ competitionId, onSaved, maxTotalCost }: MazeEditorProps) {
  const [nodes, setNodes] = useState<MazeNode[]>([])
  const [doors, setDoors] = useState<MazeDoor[]>([])
  const [startNodeId, setStartNodeId] = useState<string | null>(null)
  const [goalNodeId, setGoalNodeId] = useState<string | null>(null)
  const [fogOfWar, setFogOfWar] = useState(false)
  const [hiddenGoal, setHiddenGoal] = useState(false)
  const [mode, setMode] = useState<Mode>("node")
  const [selected, setSelected] = useState<{ type: "node" | "door"; id: string } | null>(null)
  const [doorFirstNode, setDoorFirstNode] = useState<string | null>(null)
  const [pendingDoor, setPendingDoor] = useState<{ from: string; to: string } | null>(null)
  const [pendingCost, setPendingCost] = useState("")
  const [dragging, setDragging] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [size, setSize] = useState<MazeSize>("medium")
  const [difficulty, setDifficulty] = useState<MazeDifficulty>("medium")
  const [manual, setManual] = useState(false)
  const generatedRef = useRef(false)
  // Avance de los equipos al abrir el editor, para avisar si el cambio los devuelve al inicio.
  const progressRef = useRef<{ node: string | null; doors: string[] }[]>([])
  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState("")
  const [hoveredDoor, setHoveredDoor] = useState<string | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  // Pan/zoom of the canvas — a CSS transform on a wrapper, like the participant
  // view. The SVG viewBox stays 0-100, so every node/door handler and
  // getSvgCoords keep working unchanged.
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  const panRef = useRef<{ startX: number; startY: number; panX: number; panY: number; moved: boolean } | null>(null)
  const suppressClickRef = useRef(false)

  const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))
  const resetView = () => { setScale(1); setPan({ x: 0, y: 0 }) }

  // Zoom around a focal point (cursor for wheel, container centre for buttons) so
  // the thing under the pointer stays put — center-only zoom is what made the
  // old control feel useless on a dense graph.
  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const nextS = clampScale(scale * factor)
    const k = nextS / scale
    if (k === 1) return
    const fx = (clientX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2
    const fy = (clientY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2
    setScale(nextS)
    setPan(p => ({ x: fx * (1 - k) + k * p.x, y: fy * (1 - k) + k * p.y }))
  }, [scale])

  // React's onWheel is passive, so preventDefault there can't stop the dialog
  // from scrolling. A native { passive: false } listener is the only way to
  // block page scroll while zooming over the canvas. Keep the latest zoomAt in a
  // ref so the listener never goes stale.
  const zoomAtRef = useRef(zoomAt)
  useEffect(() => { zoomAtRef.current = zoomAt }, [zoomAt])
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomAtRef.current(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY)
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])

  // Force-directed re-layout: spreads nodes to fill the canvas and pulls
  // overlapping ones apart. Runs on the current positions (+ jitter) so it stays
  // roughly stable; the admin can still nudge nodes afterwards.
  const autoArrange = useCallback(() => {
    if (nodes.length < 2) return
    const pts = nodes.map(n => ({
      id: n.id,
      x: n.x + (Math.random() - 0.5) * 0.5,
      y: n.y + (Math.random() - 0.5) * 0.5,
    }))
    const pos = new Map(pts.map((p, i) => [p.id, i]))
    const edges = doors
      .map(d => [pos.get(d.from_node), pos.get(d.to_node)] as const)
      .filter((e): e is readonly [number, number] => e[0] != null && e[1] != null)

    const N = pts.length
    // Stage 1 — Fruchterman-Reingold to untangle the topology.
    const k = Math.sqrt((100 * 100) / N) * 1.15 // ideal separation / edge length
    let temp = 22
    for (let it = 0; it < 350; it++) {
      const disp = pts.map(() => ({ x: 0, y: 0 }))
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          let dx = pts[i].x - pts[j].x
          let dy = pts[i].y - pts[j].y
          const dist = Math.hypot(dx, dy) || 0.01
          const f = (k * k) / dist
          dx /= dist; dy /= dist
          disp[i].x += dx * f; disp[i].y += dy * f
          disp[j].x -= dx * f; disp[j].y -= dy * f
        }
      }
      for (const [a, b] of edges) {
        let dx = pts[a].x - pts[b].x
        let dy = pts[a].y - pts[b].y
        const dist = Math.hypot(dx, dy) || 0.01
        const f = (dist * dist) / k
        dx /= dist; dy /= dist
        disp[a].x -= dx * f; disp[a].y -= dy * f
        disp[b].x += dx * f; disp[b].y += dy * f
      }
      for (let i = 0; i < N; i++) {
        const d = Math.hypot(disp[i].x, disp[i].y) || 0.01
        pts[i].x += (disp[i].x / d) * Math.min(d, temp)
        pts[i].y += (disp[i].y / d) * Math.min(d, temp)
      }
      temp = Math.max(0.4, temp * 0.985)
    }

    // Stage 2 — fit the bbox into [M, 100-M], centred.
    const M = 6
    const fit = () => {
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y)
      const minX = Math.min(...xs), minY = Math.min(...ys)
      const spanX = Math.max(...xs) - minX || 1
      const spanY = Math.max(...ys) - minY || 1
      const s = Math.min((100 - 2 * M) / spanX, (100 - 2 * M) / spanY)
      const offX = (100 - spanX * s) / 2
      const offY = (100 - spanY * s) / 2
      for (const p of pts) {
        p.x = offX + (p.x - minX) * s
        p.y = offY + (p.y - minY) * s
      }
    }
    fit()

    // Stage 3 — hard de-overlap: no two nodes closer than MIN_D. Clamp to the
    // canvas each pass so nothing escapes; re-fit at the end.
    const MIN_D = 12
    for (let it = 0; it < 120; it++) {
      let moved = false
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          let dx = pts[i].x - pts[j].x
          let dy = pts[i].y - pts[j].y
          const dist = Math.hypot(dx, dy) || 0.01
          if (dist >= MIN_D) continue
          const push = (MIN_D - dist) / 2
          dx /= dist; dy /= dist
          pts[i].x += dx * push; pts[i].y += dy * push
          pts[j].x -= dx * push; pts[j].y -= dy * push
          moved = true
        }
      }
      for (const p of pts) {
        p.x = Math.max(4, Math.min(96, p.x))
        p.y = Math.max(4, Math.min(96, p.y))
      }
      if (!moved) break
    }
    fit()

    const laid = new Map(pts.map(p => [p.id, {
      x: Math.round(Math.max(4, Math.min(96, p.x))),
      y: Math.round(Math.max(4, Math.min(96, p.y))),
    }]))
    setNodes(prev => prev.map(n => ({ ...n, ...laid.get(n.id)! })))
    setSelected(null)
    resetView()
    toast.success("Nodos reorganizados — ajústalos a mano si hace falta")
  }, [nodes, doors])

  // Load existing maze from backend on mount so edits persist across sessions
  useEffect(() => {
    async function loadMaze() {
      try {
        const res = await apiRequest(`/maze/${competitionId}/state`, { method: "GET", token: true })
        const config = res?.config
        progressRef.current = (res?.teams ?? []).map((t: TeamMazeState) => ({ node: t.currentNodeId, doors: t.unlockedDoors }))
        if (config) {
          if (Array.isArray(config.nodes)) setNodes(config.nodes)
          if (Array.isArray(config.doors)) setDoors(config.doors)
          if (config.startNodeId) setStartNodeId(config.startNodeId)
          if (config.goalNodeId) setGoalNodeId(config.goalNodeId)
          setFogOfWar(Boolean(config.fogOfWar))
          setHiddenGoal(Boolean(config.hiddenGoal))
        }
      } catch {
        // No maze configured yet — start with blank canvas
      }
    }
    loadMaze()
  }, [competitionId])

  const getSvgCoords = useCallback((e: React.MouseEvent) => {
    // getBoundingClientRect() already reflects the pan/zoom transform, so mapping
    // the pointer against the on-screen box gives correct 0-100 viewBox coords at
    // any scale. The SVG keeps a square viewBox (preserveAspectRatio "meet"), so
    // on a non-square box the content is letterboxed — account for that offset.
    const rect = svgRef.current!.getBoundingClientRect()
    const side = Math.min(rect.width, rect.height)
    const ox = (rect.width - side) / 2
    const oy = (rect.height - side) / 2
    return {
      x: Math.round(Math.max(4, Math.min(96, ((e.clientX - rect.left - ox) / side) * 100))),
      y: Math.round(Math.max(4, Math.min(96, ((e.clientY - rect.top - oy) / side) * 100))),
    }
  }, [])

  const nextLabel = () => {
    const used = new Set(nodes.map(n => n.label))
    for (let i = 0; i < 26; i++) {
      const l = String.fromCharCode(65 + i)
      if (!used.has(l)) return l
    }
    return `N${nodes.length}`
  }

  const handleSvgClick = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (suppressClickRef.current) { suppressClickRef.current = false; return } // was a pan drag
    if (e.target !== svgRef.current) return // click on child element, not the bg
    if (mode !== "node") return
    const { x, y } = getSvgCoords(e)
    const id = crypto.randomUUID()
    const node: MazeNode = { id, label: nextLabel(), x, y }
    setNodes(prev => [...prev, node])
    setSelected({ type: "node", id })
  }, [mode, getSvgCoords, nodes])

  const handleNodeClick = useCallback((e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation()
    if (mode === "delete") {
      setNodes(prev => prev.filter(n => n.id !== nodeId))
      setDoors(prev => prev.filter(d => d.from_node !== nodeId && d.to_node !== nodeId))
      if (startNodeId === nodeId) setStartNodeId(null)
      if (goalNodeId === nodeId) setGoalNodeId(null)
      if (selected?.id === nodeId) setSelected(null)
      return
    }
    if (mode === "door") {
      if (!doorFirstNode) {
        setDoorFirstNode(nodeId)
        return
      }
      if (doorFirstNode === nodeId) {
        setDoorFirstNode(null)
        return
      }
      // Check duplicate
      const exists = doors.some(
        d => (d.from_node === doorFirstNode && d.to_node === nodeId) ||
             (d.from_node === nodeId && d.to_node === doorFirstNode)
      )
      if (exists) {
        toast.error("Ya existe una puerta entre esos nodos")
        setDoorFirstNode(null)
        return
      }
      setPendingDoor({ from: doorFirstNode, to: nodeId })
      setPendingCost("")
      setDoorFirstNode(null)
      return
    }
    setSelected({ type: "node", id: nodeId })
  }, [mode, doorFirstNode, doors, startNodeId, goalNodeId, selected])

  const handleDoorClick = useCallback((e: React.MouseEvent, doorId: string) => {
    e.stopPropagation()
    if (mode === "delete") {
      setDoors(prev => prev.filter(d => d.id !== doorId))
      if (selected?.id === doorId) setSelected(null)
      return
    }
    setSelected({ type: "door", id: doorId })
  }, [mode, selected])

  const handleNodeMouseDown = useCallback((e: React.MouseEvent, nodeId: string) => {
    if (mode !== "move") return
    e.stopPropagation() // don't let the canvas start a pan
    e.preventDefault()
    setDragging(nodeId)
  }, [mode])

  // Pan starts only when the press lands on empty canvas (the <svg> or a wrapper
  // <div>) — presses on a node/door go to their own handlers.
  const handleCanvasMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const tag = (e.target as Element).tagName
    if (tag !== "svg" && tag !== "DIV") return
    panRef.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y, moved: false }
  }, [pan])

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (dragging) {
      const { x, y } = getSvgCoords(e)
      setNodes(prev => prev.map(n => n.id === dragging ? { ...n, x, y } : n))
      return
    }
    const p = panRef.current
    if (!p) return
    const dx = e.clientX - p.startX
    const dy = e.clientY - p.startY
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) p.moved = true
    setPan({ x: p.panX + dx, y: p.panY + dy })
  }, [dragging, getSvgCoords])

  const handleCanvasMouseUp = useCallback(() => {
    setDragging(null)
    if (panRef.current?.moved) suppressClickRef.current = true
    panRef.current = null
  }, [])

  const confirmPendingDoor = () => {
    if (!pendingDoor) return
    const cost = parseInt(pendingCost) || 10
    const door: MazeDoor = {
      id: crypto.randomUUID(),
      from_node: pendingDoor.from,
      to_node: pendingDoor.to,
      cost,
      label: "",
    }
    setDoors(prev => [...prev, door])
    setSelected({ type: "door", id: door.id })
    setPendingDoor(null)
  }

  const handleImport = () => {
    let raw: unknown
    try {
      raw = JSON.parse(importText)
    } catch {
      toast.error("JSON inválido — revisa la sintaxis")
      return
    }
    try {
      const m = parseImportedMaze(raw)
      setNodes(m.nodes)
      setDoors(m.doors)
      setStartNodeId(m.startNodeId)
      setGoalNodeId(m.goalNodeId)
      setFogOfWar(m.fogOfWar)
      setHiddenGoal(m.hiddenGoal)
      setSelected(null)
      setDoorFirstNode(null)
      setPendingDoor(null)
      setShowImport(false)
      setImportText("")
      toast.success(`Laberinto importado: ${m.nodes.length} nodos, ${m.doors.length} puertas`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo importar el laberinto")
    }
  }

  const handleExport = async () => {
    if (nodes.length === 0) return
    const idToLabel = new Map(nodes.map(n => [n.id, n.label]))
    const payload = {
      nodes: nodes.map(n => ({ label: n.label, x: n.x, y: n.y })),
      doors: doors.map(d => ({
        from: idToLabel.get(d.from_node),
        to: idToLabel.get(d.to_node),
        cost: d.cost,
        label: d.label,
      })),
      start: startNodeId ? idToLabel.get(startNodeId) ?? "" : "",
      goal: goalNodeId ? idToLabel.get(goalNodeId) ?? "" : "",
      fogOfWar,
      hiddenGoal,
    }
    const json = JSON.stringify(payload, null, 2)
    try {
      await navigator.clipboard.writeText(json)
      toast.success("JSON del laberinto copiado al portapapeles")
    } catch {
      setImportText(json)
      setShowImport(true)
    }
  }

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_PROMPT_TEMPLATE)
      toast.success("Prompt copiado al portapapeles")
    } catch {
      toast.error("No se pudo copiar el prompt")
    }
  }

  const generate = (nextSize = size, nextDifficulty = difficulty) => {
    const maze = generateMaze({
      size: nextSize, difficulty: nextDifficulty, budget: maxTotalCost ?? 0, seed: Math.floor(Math.random() * 2 ** 31),
    })
    // Sin niebla no hay nada que descubrir: se activa en la primera generación y
    // en las siguientes se respeta lo que el administrador haya elegido.
    if (!generatedRef.current) setFogOfWar(true)
    generatedRef.current = true
    setNodes(maze.nodes)
    setDoors(maze.doors)
    setStartNodeId(maze.startNodeId)
    setGoalNodeId(maze.goalNodeId)
    setSelected(null)
    setDoorFirstNode(null)
    setPendingDoor(null)
    resetView()
  }

  const updateSelectedNode = (field: keyof MazeNode, value: string | number) => {
    if (!selected || selected.type !== "node") return
    setNodes(prev => prev.map(n => n.id === selected.id ? { ...n, [field]: value } : n))
  }

  const updateSelectedDoor = (field: keyof MazeDoor, value: string | number) => {
    if (!selected || selected.type !== "door") return
    setDoors(prev => prev.map(d => d.id === selected.id ? { ...d, [field]: value } : d))
  }

  const selectedNode = selected?.type === "node" ? nodes.find(n => n.id === selected.id) : null
  const selectedDoor = selected?.type === "door" ? doors.find(d => d.id === selected.id) : null

  const route = startNodeId && goalNodeId ? cheapestRoute({ nodes, doors, startNodeId, goalNodeId }) : null
  const unreachable = route !== null && !!maxTotalCost && route > maxTotalCost
  // En un laberinto grande, los nodos de tamaño normal se taparían entre sí.
  const u = nodes.length > 16 ? 0.5 : 1

  const handleSave = async () => {
    if (nodes.length < 2) { toast.error("Necesitas al menos 2 nodos"); return }
    if (!startNodeId) { toast.error("Define un nodo de inicio (click en nodo → Start)"); return }
    if (!goalNodeId) { toast.error("Define un nodo meta (click en nodo → Meta)"); return }
    if (doors.length === 0) { toast.error("Agrega al menos una puerta"); return }

    const displaced = progressRef.current.filter(t =>
      t.doors.length > 0 && (!nodes.some(n => n.id === t.node) || t.doors.some(id => !doors.some(d => d.id === id)))
    ).length
    if (displaced > 0 && !confirm(
      `${displaced === 1 ? "1 equipo ya avanzó" : `${displaced} equipos ya avanzaron`} por salas o puertas que este cambio elimina. ` +
      "Al guardar, volverán al inicio y recuperarán los puntos gastados. ¿Continuar?"
    )) return

    setIsSaving(true)
    try {
      const { warning } = await apiRequest<{ warning: string | null }>(`/maze/${competitionId}`, {
        method: "POST",
        token: true,
        body: { nodes, doors, startNodeId, goalNodeId, fogOfWar, hiddenGoal: fogOfWar && hiddenGoal, competitionId },
      })
      toast.success("Laberinto guardado")
      if (warning) toast.warning(warning, { duration: 15_000 })
      onSaved?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setIsSaving(false)
    }
  }

  const nodeLabel = (id: string) => nodes.find(n => n.id === id)?.label ?? id.slice(0, 4)

  const modeButtons: { m: Mode; icon: React.ReactNode; label: string; color: string }[] = [
    { m: "node", icon: <MousePointer2 className="h-4 w-4" />, label: "Añadir Nodo", color: "default" },
    { m: "door", icon: <GitBranch className="h-4 w-4" />, label: "Añadir Puerta", color: "default" },
    { m: "move", icon: <Move className="h-4 w-4" />, label: "Mover", color: "default" },
    { m: "delete", icon: <Trash2 className="h-4 w-4" />, label: "Eliminar", color: "default" },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4 rounded-lg border bg-muted/30 p-4">
        <Choice title="Tamaño" options={SIZES} value={size} onChange={v => { setSize(v); if (nodes.length) generate(v) }} />
        <Choice title="Dificultad" options={DIFFICULTIES} value={difficulty} onChange={v => { setDifficulty(v); if (nodes.length) generate(size, v) }} />
        <Button type="button" className="ml-auto self-center brand-gradient" onClick={() => generate()}>
          <Wand2 className="h-4 w-4" />
          {nodes.length ? "Generar otro" : "Generar laberinto"}
        </Button>
      </div>

      {nodes.length > 0 && !manual && (
        <MazeMap
          preview
          config={{ competitionId, nodes, doors, startNodeId: startNodeId ?? "", goalNodeId: goalNodeId ?? "", fogOfWar, hiddenGoal }}
          className="h-[min(46vh,420px)]"
        />
      )}
      {nodes.length === 0 && !manual && (
        <p className="rounded-lg border border-dashed py-14 text-center text-sm text-muted-foreground">
          Elige tamaño y dificultad y genera el laberinto. Podrás generar otro o ajustarlo antes de guardar.
        </p>
      )}

      {nodes.length > 0 && (
        <p className="text-sm" data-testid="maze-summary">
          {nodes.length} salas y {doors.length} puertas.{" "}
          {route === null
            ? <span className="font-medium text-danger">No hay ninguna ruta entre el inicio y la meta.</span>
            : maxTotalCost
              ? <>La ruta más barata cuesta <b>{route}</b> de los <b>{Math.round(maxTotalCost)}</b> puntos que gana seguro quien resuelva todo.{unreachable && <span className="font-medium text-danger"> La meta podría quedar fuera de alcance.</span>}</>
              : <>La ruta más barata cuesta <b>{route}</b> puntos. <span className="text-warning">La competencia no tiene problemas: genera otro cuando los agregues para ajustar los precios.</span></>}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={fogOfWar} onCheckedChange={setFogOfWar} />
          Niebla: cada equipo ve solo lo que descubre
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={fogOfWar && hiddenGoal} onCheckedChange={setHiddenGoal} disabled={!fogOfWar} />
          Meta oculta hasta pisarla
        </label>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" aria-expanded={manual} onClick={() => setManual(v => !v)}>
            {manual ? "Volver a la vista previa" : "Ajustar a mano"}
          </Button>
          <Button type="button" className="bg-accent text-accent-foreground hover:bg-accent/90" onClick={handleSave} disabled={isSaving || nodes.length === 0}>
            <Save className="h-4 w-4" />
            {isSaving ? "Guardando..." : "Guardar laberinto"}
          </Button>
        </div>
      </div>

      {manual && <>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {modeButtons.map(({ m, icon, label }) => (
          <Button
            key={m}
            size="sm"
            variant={mode === m ? "default" : "outline"}
            onClick={() => { setMode(m); setDoorFirstNode(null); setSelected(null) }}
            className={mode === m ? "bg-accent text-accent-foreground" : ""}
          >
            {icon}
            <span className="ml-1.5 hidden sm:inline">{label}</span>
          </Button>
        ))}
        <Button
          size="sm"
          variant="outline"
          onClick={autoArrange}
          disabled={nodes.length < 2}
          title="Reorganiza los nodos para que ocupen todo el lienzo y no se solapen"
        >
          <Wand2 className="h-4 w-4 sm:mr-1.5" />
          <span className="hidden sm:inline">Auto-organizar</span>
        </Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant={showImport ? "default" : "outline"} onClick={() => setShowImport(v => !v)}>
            <Upload className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Importar</span>
          </Button>
          <Button size="sm" variant="outline" onClick={handleExport} disabled={nodes.length === 0}>
            <Download className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Exportar</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => { setNodes([]); setDoors([]); setStartNodeId(null); setGoalNodeId(null); setSelected(null) }}
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Import panel */}
      {showImport && (
        <div className="space-y-2 p-3 rounded-lg border bg-muted/20">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-medium">Importar laberinto (JSON generado con IA u otra herramienta)</Label>
            <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={copyPrompt}>
              <Copy className="h-3 w-3 mr-1" /> Copiar prompt para IA
            </Button>
          </div>
          <Textarea
            value={importText}
            onChange={e => setImportText(e.target.value)}
            placeholder={'{ "nodes": [{ "label": "A", "x": 10, "y": 50 }, { "label": "B", "x": 90, "y": 50 }], "doors": [{ "from": "A", "to": "B", "cost": 15 }], "start": "A", "goal": "B", "fogOfWar": true }'}
            className="font-mono text-xs h-40"
          />
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none">Ver formato y prompt de ejemplo</summary>
            <pre className="mt-2 whitespace-pre-wrap rounded border bg-background p-2">{AI_PROMPT_TEMPLATE}</pre>
          </details>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={handleImport} disabled={!importText.trim()}>Cargar</Button>
            <Button size="sm" variant="ghost" onClick={() => { setShowImport(false); setImportText("") }}>Cancelar</Button>
            <span className="text-xs text-warning">Reemplaza el laberinto actual. Podrás editarlo antes de guardar.</span>
          </div>
        </div>
      )}

      {/* Mode hint */}
      <p className="text-xs text-muted-foreground">
        {mode === "node" && "Haz clic en el canvas para añadir un nodo."}
        {mode === "door" && (!doorFirstNode ? "Haz clic en el nodo de origen." : `Origen: ${nodeLabel(doorFirstNode)} — ahora haz clic en el nodo destino.`)}
        {mode === "move" && "Arrastra los nodos para reposicionarlos."}
        {mode === "delete" && "Haz clic en un nodo o puerta para eliminarlo."}
        {" "}Arrastra el fondo para desplazar · rueda del ratón para acercar donde apuntas · pasa el cursor por una puerta para ver su costo.
      </p>

      {/* SVG Canvas — a large, roughly square drawing area (no wasted side bands).
          Pan by dragging the background, zoom with the wheel or the controls;
          same interaction as the participant maze view. */}
      <div
        ref={containerRef}
        className="relative mx-auto border-2 border-dashed border-muted rounded-xl bg-muted/10 overflow-hidden select-none"
        style={{ width: "min(100%, 640px)", height: "min(640px, 62vh)", touchAction: "none" }}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
      >
        <div
          className="w-full h-full"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
            transformOrigin: "center center",
          }}
        >
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          className="w-full h-full"
          style={{ cursor: panRef.current ? "grabbing" : mode === "node" ? "crosshair" : mode === "move" ? "grab" : "grab" }}
          onClick={handleSvgClick}
        >
          {/* Doors */}
          {doors.map(door => {
            const from = nodes.find(n => n.id === door.from_node)
            const to = nodes.find(n => n.id === door.to_node)
            if (!from || !to) return null
            const mx = (from.x + to.x) / 2
            const my = (from.y + to.y) / 2
            const isSelected = selected?.id === door.id
            const isHovered = hoveredDoor === door.id
            // With dozens of doors the cost badges pile into an unreadable wall,
            // so the static ones only show for few doors. The focused door's
            // badge is drawn in the overlay below (on top of the nodes).
            const showStaticCost = doors.length <= 22 && !isSelected && !isHovered
            return (
              <g
                key={door.id}
                onClick={e => handleDoorClick(e, door.id)}
                onMouseEnter={() => setHoveredDoor(door.id)}
                onMouseLeave={() => setHoveredDoor(prev => (prev === door.id ? null : prev))}
                style={{ cursor: "pointer" }}
              >
                {/* Hit area */}
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="transparent" strokeWidth={5} />
                {/* Visible line */}
                <line
                  x1={from.x} y1={from.y} x2={to.x} y2={to.y}
                  stroke={isSelected || isHovered ? "var(--accent)" : "var(--muted-foreground)"}
                  strokeWidth={(isSelected ? 1.5 : isHovered ? 1.3 : 1) * u}
                  markerEnd="url(#arrow)"
                />
                {/* Static cost badge (few-doors mode) */}
                {showStaticCost && (
                  <>
                    <rect x={mx - 5} y={my - 3.5} width={10} height={7} rx={2}
                      fill="var(--card)" stroke="var(--muted-foreground)" strokeWidth={0.5}
                    />
                    <text x={mx} y={my + 2} textAnchor="middle" fontSize={4}
                      fill="var(--foreground)" fontWeight="600">
                      {door.cost}
                    </text>
                  </>
                )}
              </g>
            )
          })}

          {/* Arrow marker */}
          <defs>
            <marker id="arrow" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto">
              <path d="M0,0 L4,2 L0,4 Z" fill="var(--muted-foreground)" />
            </marker>
          </defs>

          {/* Ghost line while picking door target */}
          {doorFirstNode && (() => {
            const from = nodes.find(n => n.id === doorFirstNode)
            if (!from) return null
            return (
              <circle cx={from.x} cy={from.y} r={5} fill="none" stroke="var(--warning)" strokeWidth={1} strokeDasharray="2 1" />
            )
          })()}

          {/* Nodes */}
          {nodes.map(node => {
            const isStart = node.id === startNodeId
            const isGoal = node.id === goalNodeId
            const isDoorFrom = node.id === doorFirstNode
            const isSelected = selected?.id === node.id
            const r = 4.5 * u

            return (
              <g
                key={node.id}
                onClick={e => handleNodeClick(e, node.id)}
                onMouseDown={e => handleNodeMouseDown(e, node.id)}
                style={{ cursor: mode === "move" ? "grab" : "pointer" }}
              >
                {/* Selection ring */}
                {(isSelected || isDoorFrom) && (
                  <circle cx={node.x} cy={node.y} r={r + 2.5}
                    fill="none" stroke={isDoorFrom ? "var(--warning)" : "var(--accent)"} strokeWidth={1} strokeDasharray="2 1" />
                )}
                {/* Node circle */}
                <circle
                  cx={node.x} cy={node.y} r={r}
                  fill={isGoal ? "var(--warning)" : isStart ? "var(--success)" : "var(--card)"}
                  stroke={isSelected ? "var(--accent)" : isGoal ? "var(--warning)" : isStart ? "var(--success)" : "var(--muted-foreground)"}
                  strokeWidth={1}
                />
                {/* Label */}
                <text x={node.x} y={node.y + (u < 1 ? r + 2.2 : 1.5)} textAnchor="middle" fontSize={u < 1 ? 1.7 : 4}
                  fill={u < 1 ? "var(--foreground)" : isGoal ? "var(--warning-foreground)" : isStart ? "var(--success-foreground)" : "var(--foreground)"} fontWeight="700">
                  {u < 1 ? node.label : node.label.slice(0, 4)}
                </text>
                {/* Start/Goal icon below */}
                <text x={node.x} y={u < 1 ? node.y + 0.9 : node.y + r + 4} textAnchor="middle" fontSize={3.5 * (u < 1 ? 0.7 : 1)}>
                  {isStart ? "🚀" : isGoal ? "🏆" : ""}
                </text>
              </g>
            )
          })}

          {/* Focused door cost — drawn last so it sits above the nodes instead
              of being hidden behind them on hover. */}
          {Array.from(new Set([
            hoveredDoor,
            selected?.type === "door" ? selected.id : null,
          ].filter(Boolean) as string[])).map(id => {
            const door = doors.find(d => d.id === id)
            const from = door && nodes.find(n => n.id === door.from_node)
            const to = door && nodes.find(n => n.id === door.to_node)
            if (!door || !from || !to) return null
            const mx = (from.x + to.x) / 2
            const my = (from.y + to.y) / 2
            const isSel = selected?.type === "door" && selected.id === id
            return (
              <g key={`cost-${id}`} style={{ pointerEvents: "none" }}>
                <rect x={mx - 5.5} y={my - 4} width={11} height={8} rx={2}
                  fill={isSel ? "var(--accent)" : "var(--card)"} stroke="var(--accent)" strokeWidth={0.7} />
                <text x={mx} y={my + 2} textAnchor="middle" fontSize={4.2}
                  fill={isSel ? "var(--accent-foreground)" : "var(--accent)"} fontWeight="700">
                  {door.cost}
                </text>
              </g>
            )
          })}

          {nodes.length === 0 && (
            <text x="50" y="50" textAnchor="middle" fontSize="5" fill="var(--muted-foreground)">
              Haz clic para añadir nodos
            </text>
          )}
        </svg>
        </div>

        {/* Zoom controls — bottom-right, like the participant view */}
        <div className="absolute bottom-3 right-3 flex flex-col gap-1">
          <Button type="button" size="icon" variant="outline" className="h-7 w-7 bg-background/90" title="Acercar" onClick={() => zoomAt(1.4)}>
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="icon" variant="outline" className="h-7 w-7 bg-background/90" title="Alejar" onClick={() => zoomAt(1 / 1.4)}>
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="icon" variant="outline" className="h-7 w-7 bg-background/90" title="Restablecer vista" onClick={resetView}>
            <Maximize className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Pending door cost dialog */}
      {pendingDoor && (
        <div className="flex items-center gap-3 p-3 rounded-lg border bg-warning/10 border-warning/30">
          <GitBranch className="h-4 w-4 text-warning shrink-0" />
          <span className="text-sm font-medium text-warning ">
            Puerta {nodeLabel(pendingDoor.from)} → {nodeLabel(pendingDoor.to)} — Costo:
          </span>
          <Input
            type="number"
            min={1}
            value={pendingCost}
            placeholder="10"
            onChange={e => setPendingCost(e.target.value)}
            className="w-20 h-7 text-sm"
            autoFocus
            onKeyDown={e => e.key === "Enter" && confirmPendingDoor()}
          />
          <Button size="sm" onClick={confirmPendingDoor} className="bg-warning text-warning-foreground hover:bg-warning/90 h-7">
            Confirmar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPendingDoor(null)} className="h-7">
            Cancelar
          </Button>
        </div>
      )}

      {/* Inspector panel */}
      {selectedNode && (
        <div className="flex flex-wrap items-end gap-4 p-3 rounded-lg border bg-muted/20">
          <div className="space-y-1">
            <Label className="text-xs">Etiqueta</Label>
            <Input
              value={selectedNode.label}
              onChange={e => updateSelectedNode("label", e.target.value)}
              className="h-7 w-32 text-sm"
              maxLength={20}
            />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={startNodeId === selectedNode.id ? "default" : "outline"}
              className={startNodeId === selectedNode.id ? "bg-success text-success-foreground hover:bg-success/90 h-7" : "h-7"}
              onClick={() => setStartNodeId(prev => prev === selectedNode.id ? null : selectedNode.id)}
            >
              <Flag className="h-3 w-3 mr-1" />
              {startNodeId === selectedNode.id ? "✓ Inicio" : "Marcar Inicio"}
            </Button>
            <Button
              size="sm"
              variant={goalNodeId === selectedNode.id ? "default" : "outline"}
              className={goalNodeId === selectedNode.id ? "bg-warning text-warning-foreground hover:bg-warning/90 h-7" : "h-7"}
              onClick={() => setGoalNodeId(prev => prev === selectedNode.id ? null : selectedNode.id)}
            >
              <Trophy className="h-3 w-3 mr-1" />
              {goalNodeId === selectedNode.id ? "✓ Meta" : "Marcar Meta"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-danger hover:text-danger"
              onClick={() => handleNodeClick({ stopPropagation: () => {} } as React.MouseEvent, selectedNode.id)}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
          <div className="text-xs text-muted-foreground">
            Pos: ({selectedNode.x}, {selectedNode.y})
          </div>
        </div>
      )}

      {selectedDoor && (
        <div className="flex flex-wrap items-end gap-4 p-3 rounded-lg border bg-muted/20">
          <div className="text-sm font-medium">
            Puerta: {nodeLabel(selectedDoor.from_node)} → {nodeLabel(selectedDoor.to_node)}
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Costo (pts)</Label>
            <Input
              type="number"
              min={1}
              value={selectedDoor.cost}
              onChange={e => updateSelectedDoor("cost", parseInt(e.target.value) || 1)}
              className="h-7 w-20 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Descripción (opcional)</Label>
            <Input
              value={selectedDoor.label}
              onChange={e => updateSelectedDoor("label", e.target.value)}
              className="h-7 w-40 text-sm"
              placeholder="Ej: Camino rápido"
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-danger hover:text-danger"
            onClick={() => {
              setDoors(prev => prev.filter(d => d.id !== selectedDoor.id))
              setSelected(null)
            }}
          >
            <Trash2 className="h-3 w-3 mr-1" />
            Eliminar
          </Button>
        </div>
      )}

      </>}
    </div>
  )
}
