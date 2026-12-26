/** Laberinto de dibujo, siempre el mismo para una misma clave. Solo decora: no
 *  tiene relación con el laberinto que se juega en la competencia. */
export interface MiniMaze {
  /** Paredes. */
  walls: string
  /** Camino de la entrada a la salida, por el centro de las celdas. */
  route: string
  exit: { x: number; y: number }
  /** Camino entre dos celdas (columna, fila). */
  between: (from: [number, number], to: [number, number]) => string
}

export const CELL = 20

export function hashOf(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return h >>> 0
}

export function miniMaze(key: string, cols: number, rows: number): MiniMaze {
  let state = hashOf(key) || 1
  const random = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5
    return (state >>> 0) / 2 ** 32
  }
  const cell = (x: number, y: number) => y * cols + x
  const start = cell(0, Math.floor(random() * rows)), end = cell(cols - 1, Math.floor(random() * rows))
  const parent = new Array<number>(cols * rows).fill(-1)
  parent[start] = start
  const stack = [start]
  while (stack.length) {
    const current = stack[stack.length - 1], x = current % cols, y = Math.floor(current / cols)
    const next = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]
      .filter(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && parent[cell(a, b)] < 0)
    if (!next.length) { stack.pop(); continue }
    const [a, b] = next[Math.floor(random() * next.length)]
    parent[cell(a, b)] = current
    stack.push(cell(a, b))
  }

  const linked = (a: number, b: number) => parent[a] === b || parent[b] === a
  let walls = ""
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (x + 1 < cols && !linked(cell(x, y), cell(x + 1, y))) walls += `M${(x + 1) * CELL} ${y * CELL}v${CELL}`
    if (y + 1 < rows && !linked(cell(x, y), cell(x, y + 1))) walls += `M${x * CELL} ${(y + 1) * CELL}h${CELL}`
  }

  const center = (c: number) => ({ x: (c % cols + 0.5) * CELL, y: (Math.floor(c / cols) + 0.5) * CELL })
  const cells = [end]
  while (cells[0] !== start) cells.unshift(parent[cells[0]])
  const points = cells.map(center)
  const route = `M${-CELL} ${points[0].y}` + points.map(p => `L${p.x} ${p.y}`).join("")
  const toRoot = (c: number) => {
    const path = [c]
    while (parent[c] !== c) path.push(c = parent[c])
    return path
  }
  const between: MiniMaze["between"] = (from, to) => {
    const a = toRoot(cell(...from)), b = toRoot(cell(...to))
    // Quita el tramo común hasta la raíz y deja un solo punto de encuentro.
    while (a.length > 1 && b.length > 1 && a[a.length - 2] === b[b.length - 2]) { a.pop(); b.pop() }
    return "M" + [...a, ...b.reverse().slice(1)].map(c => `${center(c).x} ${center(c).y}`).join("L")
  }
  return { walls, route, exit: points[points.length - 1], between }
}
