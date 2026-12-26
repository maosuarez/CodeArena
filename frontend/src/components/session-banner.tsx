"use client"

import { Button } from "@/components/ui/button"
import { useAuth } from "@/hooks/useAuth"

/** Aparece si no se pudo comprobar la sesión: sigue guardada, falta el servidor. */
export function SessionBanner() {
  const { unreachable, retry } = useAuth()
  if (!unreachable) return null
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-warning/30 bg-warning/10 px-4 py-2 text-sm text-warning">
      No pudimos conectar con el servidor. Tu sesión sigue guardada; volvemos a intentarlo cada pocos segundos.
      <Button size="sm" variant="outline" className="h-8 text-foreground" onClick={retry}>Reintentar ahora</Button>
    </div>
  )
}
