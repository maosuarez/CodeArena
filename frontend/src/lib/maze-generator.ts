import type { MazeConfig, MazeDoor, MazeNode } from "@/lib/types"

export type MazeSize = "short" | "medium" | "long"
export type MazeDifficulty = "easy" | "medium" | "hard"
export type MazeGraph = Pick<MazeConfig, "nodes" | "doors" | "startNodeId" | "goalNodeId">

const LAYOUT: Record<MazeSize, { columns: number; lanes: number }> = {
  short: { columns: 6, lanes: 3 },
  medium: { columns: 10, lanes: 4 },
  long: { columns: 14, lanes: 5 },
}

/** `share`: parte de los puntos garantizados que cuesta la ruta más barata.
 *  `prune`: probabilidad de quitar una puerta sobrante, lo que deja caminos sin salida. */
const RULES: Record<MazeDifficulty, { share: number; prune: number }> = {
  easy: { share: 0.4, prune: 0.15 },
  medium: { share: 0.6, prune: 0.3 },
  hard: { share: 0.8, prune: 0.45 },
}

/** Precios de referencia cuando la competencia aún no tiene problemas. */
export const DEFAULT_BUDGET = 1000

const NAMES = [
  "Claro", "Sendero", "Arroyo", "Roble", "Molino", "Granja", "Colina", "Ermita", "Cascada", "Pinar", "Huerto", "Laguna", "Establo", "Vivero", "Prado", "Zarzal",
  "Gruta", "Túnel", "Mina", "Cristal", "Lago", "Pozo", "Fósil", "Abismo", "Eco", "Caverna", "Géiser", "Cantera", "Sima", "Grieta", "Cuarzo", "Galería",
  "Forja", "Puente", "Muralla", "Foso", "Mercado", "Plaza", "Taller", "Archivo", "Capilla", "Jardín", "Cuartel", "Armería", "Patio", "Herrería", "Teatro", "Acueducto",
  "Torre", "Balcón", "Mirador", "Campana", "Terraza", "Bóveda", "Trono", "Cúpula", "Faro", "Nevado", "Refugio", "Cornisa", "Glaciar", "Pico", "Ventisca", "Nido",
]
const NAMES_PER_ZONE = 16

/** Generador con semilla (mulberry32): la misma semilla da el mismo laberinto. */
function seeded(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Costo de la ruta más barata del inicio a la meta, o null si no hay ninguna. */
export function cheapestRoute({ nodes, doors, startNodeId, goalNodeId }: MazeGraph): number | null {
  const best = new Map<string, number>([[startNodeId, 0]])
  for (let i = 0; i < nodes.length; i++) {
    let changed = false
    for (const d of doors) {
      for (const [from, to] of [[d.from_node, d.to_node], [d.to_node, d.from_node]]) {
        const cost = (best.get(from) ?? Infinity) + d.cost
        if (cost < (best.get(to) ?? Infinity)) { best.set(to, cost); changed = true }
      }
    }
    if (!changed) break
  }
  return best.get(goalNodeId) ?? null
}

/** Laberinto por columnas: cada sala se une solo con la columna siguiente y sin
 *  cruces. Una puerta se quita únicamente si su destino conserva otra entrada, así
 *  que toda sala es alcanzable desde el inicio. */
export function generateMaze({ size, difficulty, budget, seed }: {
  size: MazeSize
  difficulty: MazeDifficulty
  /** Puntos garantizados a quien resuelva todos los problemas. */
  budget: number
  seed: number
}): MazeGraph {
  const { columns, lanes } = LAYOUT[size]
  const { share, prune } = RULES[difficulty]
  const random = seeded(seed)
  const middle = (lanes - 1) / 2
  // Ids propios de cada laberinto: si se repitieran, las puertas abiertas en uno
  // aparecerían abiertas en el que lo reemplace.
  const tag = seed.toString(36)
  const pool = Array.from({ length: 4 }, (_, z) => {
    const names = NAMES.slice(z * NAMES_PER_ZONE, (z + 1) * NAMES_PER_ZONE)
    return names.map(name => ({ name, order: random() })).sort((a, b) => a.order - b.order).map(n => n.name)
  })

  const nodes: MazeNode[] = []
  const grid: number[][] = []
  for (let c = 0; c < columns; c++) {
    const edge = c === 0 || c === columns - 1
    const rows = edge ? [middle] : Array.from({ length: lanes }, (_, l) => l)
    if (!edge) {
      const keep = Math.min(Math.max(3, lanes - 1), 2 + Math.floor(random() * (lanes - 1)))
      while (rows.length > keep) rows.splice(Math.floor(random() * rows.length), 1)
    }
    grid.push(rows.map(row => {
      const x = 4 + (c * 92) / (columns - 1) + (edge ? 0 : (random() - 0.5) * (18 / columns))
      const y = 50 + (row - middle) * 20 + (edge ? 0 : (random() - 0.5) * 5)
      const zone = Math.min(3, Math.floor(x / 25))
      const label = c === 0 ? "Entrada" : c === columns - 1 ? "Meta" : pool[zone].pop() ?? `Sala ${nodes.length}`
      nodes.push({ id: `n${tag}-${nodes.length}`, label, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })
      return nodes.length - 1
    }))
  }

  const doors: MazeDoor[] = []
  const weights: number[] = []
  for (let c = 0; c < columns - 1; c++) {
    const [from, to] = [grid[c], grid[c + 1]]
    const links: [number, number][] = [[from[0], to[0]]]
    for (let i = 0, j = 0; i < from.length - 1 || j < to.length - 1;) {
      const roll = random()
      if (j === to.length - 1 || (i < from.length - 1 && roll < 0.38)) i++
      else if (i === from.length - 1 || roll < 0.76) j++
      else { i++; j++ }
      links.push([from[i], to[j]])
    }
    for (let k = links.length - 1; k >= 0; k--) {
      const entries = links.filter(l => l[1] === links[k][1]).length
      if (entries > 1 && random() < prune) links.splice(k, 1)
    }
    for (const [a, b] of links) {
      doors.push({ id: `d${tag}-${doors.length}`, from_node: nodes[a].id, to_node: nodes[b].id, cost: 1, label: "" })
      weights.push([3, 4, 5, 6, 8][Math.floor(random() * 5)])
    }
  }

  const graph = { nodes, doors, startNodeId: nodes[0].id, goalNodeId: nodes[nodes.length - 1].id }
  const target = (budget > 0 ? budget : DEFAULT_BUDGET) * share
  const priced = (scale: number, step: number): MazeGraph => ({
    ...graph,
    doors: doors.map((d, i) => ({ ...d, cost: Math.max(step, Math.round((weights[i] * scale) / step) * step) })),
  })
  const step = target / columns >= 20 ? 5 : 1
  let scale = target / cheapestRoute({ ...graph, doors: doors.map((d, i) => ({ ...d, cost: weights[i] })) })!
  let maze = priced(scale, step)
  // El redondeo puede encarecer un poco la ruta: se abarata hasta que quepa.
  for (let i = 0; i < 100 && cheapestRoute(maze)! > target; i++) maze = priced((scale *= 0.97), step)
  return maze
}
