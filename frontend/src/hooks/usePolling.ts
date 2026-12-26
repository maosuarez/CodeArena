import { useCallback, useEffect, useRef } from "react"

/** Repite `callback` mientras la pestaña esté visible, y enseguida al volver a
 *  ella. Es el respaldo de los eventos en vivo, que pueden perderse. */
export function usePolling(callback: () => void, intervalMs = 10_000) {
  const latest = useRef(callback)
  latest.current = callback

  useEffect(() => {
    const run = () => { if (document.visibilityState === "visible") latest.current() }
    const id = setInterval(run, intervalMs)
    document.addEventListener("visibilitychange", run)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", run)
    }
  }, [intervalMs])
}

/** Recarga pronto tras un evento en vivo: agrupa los seguidos y reparte a los
 *  navegadores en un par de segundos, para que un aula entera no pregunte a la vez. */
export function useRefreshSoon(callback: () => void, spreadMs = 2_000) {
  const latest = useRef(callback)
  latest.current = callback
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  return useCallback(() => {
    if (timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      latest.current()
    }, Math.random() * spreadMs)
  }, [spreadMs])
}
