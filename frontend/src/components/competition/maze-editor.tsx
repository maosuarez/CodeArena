"use client"

import { useState, useRef, useCallback, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"
import { apiRequest } from "@/lib/api"
import { MazeNode, MazeDoor } from "@/lib/types"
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
  Copy,
} from "lucide-react"

type Mode = "node" | "door" | "move" | "delete"

// Pan/zoom bounds — same feel as the participant maze view (maze-view.tsx).
const MIN_SCALE = 0.5
const MAX_SCALE = 4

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
  "fogOfWar": true
}

Reglas:
- "x" e "y" van de 0 a 100 (posición en el lienzo). Reparte los nodos para que no se solapen.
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
    const label = String(n.label ?? n.id ?? `N${i}`).slice(0, 8)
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

  return { nodes, doors, startNodeId, goalNodeId, fogOfWar: Boolean(r.fogOfWar) }
}

interface MazeEditorProps {
  competitionId: string
  onSaved?: () => void
  /** Suma de puntos obtenibles resolviendo todos los retos de la competencia
   * (scoring × cantidad de problemas por dificultad). El costo total de las
   * puertas del laberinto no puede superarlo: como es tipo "frog war" (no se
   * conoce el mapa), en el peor caso un equipo puede tener que abrir todas las
   * puertas — si resolvió todos los retos, debe alcanzarle igual para llegar
   * a la meta. */
  maxTotalCost?: number
}

export default function MazeEditor({ competitionId, onSaved, maxTotalCost }: MazeEditorProps) {
  const [nodes, setNodes] = useState<MazeNode[]>([])
  const [doors, setDoors] = useState<MazeDoor[]>([])
  const [startNodeId, setStartNodeId] = useState<string | null>(null)
  const [goalNodeId, setGoalNodeId] = useState<string | null>(null)
  const [fogOfWar, setFogOfWar] = useState(false)
  const [mode, setMode] = useState<Mode>("node")
  const [selected, setSelected] = useState<{ type: "node" | "door"; id: string } | null>(null)
  const [doorFirstNode, setDoorFirstNode] = useState<string | null>(null)
  const [pendingDoor, setPendingDoor] = useState<{ from: string; to: string } | null>(null)
  const [pendingCost, setPendingCost] = useState("")
  const [dragging, setDragging] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState("")
  const svgRef = useRef<SVGSVGElement>(null)

  // Pan/zoom of the canvas — a CSS transform on a wrapper, exactly like the
  // participant view. The SVG viewBox stays 0-100, so every node/door handler
  // and getSvgCoords keep working unchanged.
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  const panRef = useRef<{ startX: number; startY: number; panX: number; panY: number; moved: boolean } | null>(null)
  const suppressClickRef = useRef(false)

  const zoomBy = (factor: number) =>
    setScale(prev => Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev * factor)))
  const resetView = () => { setScale(1); setPan({ x: 0, y: 0 }) }

  // React's onWheel is passive, so preventDefault there can't stop the dialog
  // from scrolling. A native { passive: false } listener is the only way to
  // block page scroll while zooming over the canvas.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.1 : 0.9
      setScale(prev => Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev * factor)))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])

  // Load existing maze from backend on mount so edits persist across sessions
  useEffect(() => {
    async function loadMaze() {
      try {
        const res = await apiRequest(`/maze/${competitionId}/state`, { method: "GET", token: true })
        const config = res?.config
        if (config) {
          if (Array.isArray(config.nodes)) setNodes(config.nodes)
          if (Array.isArray(config.doors)) setDoors(config.doors)
          if (config.startNodeId) setStartNodeId(config.startNodeId)
          if (config.goalNodeId) setGoalNodeId(config.goalNodeId)
          setFogOfWar(Boolean(config.fogOfWar))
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

  const totalDoorCost = doors.reduce((sum, d) => sum + (d.cost || 0), 0)
  const overBudget = maxTotalCost != null && totalDoorCost > maxTotalCost

  const handleSave = async () => {
    if (nodes.length < 2) { toast.error("Necesitas al menos 2 nodos"); return }
    if (!startNodeId) { toast.error("Define un nodo de inicio (click en nodo → Start)"); return }
    if (!goalNodeId) { toast.error("Define un nodo meta (click en nodo → Meta)"); return }
    if (doors.length === 0) { toast.error("Agrega al menos una puerta"); return }
    if (overBudget) {
      toast.error(
        `El costo total de las puertas (${totalDoorCost}) supera los puntos obtenibles resolviendo todos los retos (${maxTotalCost}). Un equipo que resuelva todo podría no alcanzar la meta.`
      )
      return
    }

    setIsSaving(true)
    try {
      await apiRequest(`/maze/${competitionId}`, {
        method: "POST",
        token: true,
        body: { nodes, doors, startNodeId, goalNodeId, fogOfWar, competitionId },
      })
      toast.success("Laberinto guardado")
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
    <div className="space-y-3">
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
        <label className="flex items-center gap-2 text-xs text-muted-foreground ml-2">
          <Switch checked={fogOfWar} onCheckedChange={setFogOfWar} />
          Modo niebla (fog of war)
        </label>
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
          <Button size="sm" className="bg-accent hover:bg-accent/90" onClick={handleSave} disabled={isSaving}>
            <Save className="h-4 w-4 mr-1.5" />
            {isSaving ? "Guardando..." : "Guardar Laberinto"}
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
            <span className="text-xs text-amber-600">Reemplaza el laberinto actual. Podrás editarlo antes de guardar.</span>
          </div>
        </div>
      )}

      {/* Mode hint */}
      <p className="text-xs text-muted-foreground">
        {mode === "node" && "Haz clic en el canvas para añadir un nodo."}
        {mode === "door" && (!doorFirstNode ? "Haz clic en el nodo de origen." : `Origen: ${nodeLabel(doorFirstNode)} — ahora haz clic en el nodo destino.`)}
        {mode === "move" && "Arrastra los nodos para reposicionarlos."}
        {mode === "delete" && "Haz clic en un nodo o puerta para eliminarlo."}
        {" "}Arrastra el fondo para desplazar · rueda del ratón o los botones para acercar.
      </p>

      {/* SVG Canvas — pan by dragging the background, zoom with the wheel or the
          controls; same interaction as the participant maze view. */}
      <div
        ref={containerRef}
        className="relative border-2 border-dashed border-muted rounded-xl bg-muted/10 overflow-hidden select-none"
        style={{ height: 480, touchAction: "none" }}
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
            return (
              <g key={door.id} onClick={e => handleDoorClick(e, door.id)} style={{ cursor: "pointer" }}>
                {/* Hit area */}
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="transparent" strokeWidth={4} />
                {/* Visible line */}
                <line
                  x1={from.x} y1={from.y} x2={to.x} y2={to.y}
                  stroke={isSelected ? "#6366f1" : "#94a3b8"}
                  strokeWidth={isSelected ? 1.5 : 1}
                  markerEnd="url(#arrow)"
                />
                {/* Cost badge */}
                <rect x={mx - 5} y={my - 3.5} width={10} height={7} rx={2}
                  fill={isSelected ? "#6366f1" : "white"}
                  stroke={isSelected ? "#6366f1" : "#94a3b8"}
                  strokeWidth={0.5}
                />
                <text x={mx} y={my + 2} textAnchor="middle" fontSize={4}
                  fill={isSelected ? "white" : "#475569"} fontWeight="600">
                  {door.cost}
                </text>
              </g>
            )
          })}

          {/* Arrow marker */}
          <defs>
            <marker id="arrow" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto">
              <path d="M0,0 L4,2 L0,4 Z" fill="#94a3b8" />
            </marker>
          </defs>

          {/* Ghost line while picking door target */}
          {doorFirstNode && (() => {
            const from = nodes.find(n => n.id === doorFirstNode)
            if (!from) return null
            return (
              <circle cx={from.x} cy={from.y} r={5} fill="none" stroke="#f59e0b" strokeWidth={1} strokeDasharray="2 1" />
            )
          })()}

          {/* Nodes */}
          {nodes.map(node => {
            const isStart = node.id === startNodeId
            const isGoal = node.id === goalNodeId
            const isDoorFrom = node.id === doorFirstNode
            const isSelected = selected?.id === node.id
            const r = 4.5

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
                    fill="none" stroke={isDoorFrom ? "#f59e0b" : "#6366f1"} strokeWidth={1} strokeDasharray="2 1" />
                )}
                {/* Node circle */}
                <circle
                  cx={node.x} cy={node.y} r={r}
                  fill={isGoal ? "#f59e0b" : isStart ? "#22c55e" : "white"}
                  stroke={isSelected ? "#6366f1" : isGoal ? "#d97706" : isStart ? "#16a34a" : "#64748b"}
                  strokeWidth={1}
                />
                {/* Label */}
                <text x={node.x} y={node.y + 1.5} textAnchor="middle" fontSize={4}
                  fill={isGoal || isStart ? "white" : "#1e293b"} fontWeight="700">
                  {node.label}
                </text>
                {/* Start/Goal icon below */}
                <text x={node.x} y={node.y + r + 4} textAnchor="middle" fontSize={3.5}>
                  {isStart ? "🚀" : isGoal ? "🏆" : ""}
                </text>
              </g>
            )
          })}

          {nodes.length === 0 && (
            <text x="50" y="50" textAnchor="middle" fontSize="5" fill="#94a3b8">
              Haz clic para añadir nodos
            </text>
          )}
        </svg>
        </div>

        {/* Zoom controls — bottom-right, like the participant view */}
        <div className="absolute bottom-3 right-3 flex flex-col gap-1">
          <Button type="button" size="icon" variant="outline" className="h-7 w-7 bg-background/90" title="Acercar" onClick={() => zoomBy(1.25)}>
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="icon" variant="outline" className="h-7 w-7 bg-background/90" title="Alejar" onClick={() => zoomBy(0.8)}>
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="icon" variant="outline" className="h-7 w-7 bg-background/90" title="Restablecer vista" onClick={resetView}>
            <Maximize className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Pending door cost dialog */}
      {pendingDoor && (
        <div className="flex items-center gap-3 p-3 rounded-lg border bg-amber-50 dark:bg-amber-950 border-amber-200">
          <GitBranch className="h-4 w-4 text-amber-600 shrink-0" />
          <span className="text-sm font-medium text-amber-800 dark:text-amber-200">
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
          <Button size="sm" onClick={confirmPendingDoor} className="bg-amber-600 hover:bg-amber-700 h-7">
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
              className="h-7 w-20 text-sm font-mono"
              maxLength={4}
            />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={startNodeId === selectedNode.id ? "default" : "outline"}
              className={startNodeId === selectedNode.id ? "bg-green-600 hover:bg-green-700 h-7" : "h-7"}
              onClick={() => setStartNodeId(prev => prev === selectedNode.id ? null : selectedNode.id)}
            >
              <Flag className="h-3 w-3 mr-1" />
              {startNodeId === selectedNode.id ? "✓ Inicio" : "Marcar Inicio"}
            </Button>
            <Button
              size="sm"
              variant={goalNodeId === selectedNode.id ? "default" : "outline"}
              className={goalNodeId === selectedNode.id ? "bg-yellow-500 hover:bg-yellow-600 h-7" : "h-7"}
              onClick={() => setGoalNodeId(prev => prev === selectedNode.id ? null : selectedNode.id)}
            >
              <Trophy className="h-3 w-3 mr-1" />
              {goalNodeId === selectedNode.id ? "✓ Meta" : "Marcar Meta"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-red-500 hover:text-red-700"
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
            className="h-7 text-red-500 hover:text-red-700"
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

      {/* Summary */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span>{nodes.length} nodos</span>
        <span>{doors.length} puertas</span>
        {startNodeId && <Badge variant="outline" className="text-xs py-0 text-green-600">🚀 Inicio: {nodeLabel(startNodeId)}</Badge>}
        {goalNodeId && <Badge variant="outline" className="text-xs py-0 text-yellow-600">🏆 Meta: {nodeLabel(goalNodeId)}</Badge>}
        {fogOfWar && <Badge variant="outline" className="text-xs py-0 text-indigo-600">🌫️ Niebla activa</Badge>}
        {maxTotalCost != null && (
          <Badge variant="outline" className={`text-xs py-0 ${overBudget ? "text-red-600 border-red-400" : "text-muted-foreground"}`}>
            💰 Costo total: {totalDoorCost} / {maxTotalCost} pts
          </Badge>
        )}
      </div>
      {overBudget && (
        <p className="text-xs text-red-500">
          El costo total de las puertas supera los puntos obtenibles resolviendo todos los retos. Reduce algún costo antes de guardar.
        </p>
      )}
    </div>
  )
}
