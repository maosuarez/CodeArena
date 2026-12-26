"use client"
import { useWsHealth } from "@/hooks/useWsHealth"

/** Va en el flujo de la página y no como aviso flotante, que tapaba "Resolver". */
export function LiveStatusBanner() {
  const isLive = useWsHealth()
  if (isLive) return null
  return (
    <div role="status" className="w-full border-b border-warning/30 bg-warning/10 text-warning text-center text-xs py-1.5 px-4">
      Sin conexión en vivo. Los datos se actualizan cada 10 segundos.
    </div>
  )
}
