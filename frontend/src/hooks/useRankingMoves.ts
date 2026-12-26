import { useEffect, useLayoutEffect, useRef, useState } from "react"

const SHOWN_MS = 8_000
const MOVE_MS = 750
const EASING = "cubic-bezier(.3,.7,.2,1)"

type Row = { id: string; points: number }
type Place = { place: number; points: number }
export type Move = { places: number; points: number }

/** Anima los cambios de orden de una lista y recuerda unos segundos cuánto subió
 *  cada fila. Las filas son los hijos directos de `list` y llevan `data-row`.
 *  Al cambiar `view` se toma una referencia nueva, sin animar. */
export function useRankingMoves(rows: Row[], view: string) {
  const list = useRef<HTMLOListElement>(null)
  const last = useRef<{ view: string; places: Map<string, Place> } | null>(null)
  const tops = useRef(new Map<string, number>())
  const running = useRef(new Map<string, Animation>())
  // Desde dónde se cuenta cada cambio que aún se muestra.
  const since = useRef(new Map<string, Place & { until: number }>())
  const wasHidden = useRef(false)
  const [moves, setMoves] = useState<Record<string, Move>>({})

  useEffect(() => {
    const onChange = () => { if (document.visibilityState === "hidden") wasHidden.current = true }
    document.addEventListener("visibilitychange", onChange)
    return () => document.removeEventListener("visibilitychange", onChange)
  }, [])

  useLayoutEffect(() => {
    const items = [...(list.current?.children ?? [])] as HTMLElement[]
    const before = last.current, oldTops = tops.current
    const places = new Map(rows.map((r, i) => [r.id, { place: i, points: r.points }]))
    tops.current = new Map(items.map(el => [el.dataset.row!, el.offsetTop]))
    if (!rows.length) return
    last.current = { view, places }

    // Lo ocurrido con la pestaña oculta no se reproduce al volver.
    const visible = document.visibilityState === "visible"
    const fresh = !before || before.view !== view || !visible || wasHidden.current
    if (visible) wasHidden.current = false
    if (fresh) {
      running.current.forEach(a => a.cancel())
      running.current.clear()
      since.current.clear()
      setMoves({})
      return
    }

    const now = Date.now()
    let changed = false
    for (const [id, next] of places) {
      const old = before.places.get(id)
      if (!old || (old.place === next.place && old.points === next.points)) continue
      const from = since.current.get(id)
      since.current.set(id, { ...(from && from.until > now ? from : old), until: now + SHOWN_MS })
      changed = true
    }
    if (!changed) return
    setMoves(movesOf(since.current, places, now))

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const listTop = list.current!.getBoundingClientRect().top
    for (const el of items) {
      const id = el.dataset.row!, top = tops.current.get(id)!, was = oldTops.get(id)
      if (was === undefined) continue
      // Si aún se movía, continúa desde donde se ve.
      const shift = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42
      const delta = was + shift - top
      running.current.get(id)?.cancel()
      const onScreen = [top, top + delta].some(y => listTop + y + el.offsetHeight > 0 && listTop + y < window.innerHeight)
      if (Math.abs(delta) < 1 || !onScreen) continue
      // La que sube pasa por encima.
      const zIndex = delta > 0 ? 2 : 1
      const animation = el.animate(
        [{ transform: `translateY(${delta}px)`, zIndex }, { transform: "none", zIndex }],
        { duration: MOVE_MS, easing: EASING },
      )
      running.current.set(id, animation)
      animation.onfinish = () => running.current.delete(id)
    }
  }, [rows, view])

  // Retira los indicadores vencidos.
  useEffect(() => {
    if (!Object.keys(moves).length) return
    const next = Math.min(...[...since.current.values()].map(s => s.until))
    const timer = setTimeout(() => {
      const now = Date.now()
      since.current.forEach((s, id) => { if (s.until <= now) since.current.delete(id) })
      setMoves(movesOf(since.current, last.current?.places ?? new Map(), now))
    }, Math.max(0, next - Date.now()) + 20)
    return () => clearTimeout(timer)
  }, [moves])

  return { list, moves }
}

function movesOf(since: Map<string, Place & { until: number }>, places: Map<string, Place>, now: number) {
  const moves: Record<string, Move> = {}
  since.forEach((from, id) => {
    const to = places.get(id)
    if (!to || from.until <= now) return
    moves[id] = { places: from.place - to.place, points: to.points - from.points }
  })
  return moves
}
