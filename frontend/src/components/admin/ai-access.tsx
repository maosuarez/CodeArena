"use client"

import { useEffect, useState } from "react"
import { Bot, Copy, Unplug } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { ApiError, apiRequest } from "@/lib/api"

type Connection = { connectionId: string; clientName: string; createdAt: string; lastUsedAt: string }
type Action = { username: string; clientName: string; action: string; target: string; result: string; at: string }

const when = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" })

/** Conexiones de IA del administrador y lo que han cambiado. */
export function AiAccess() {
  const [url, setUrl] = useState("")
  const [connections, setConnections] = useState<Connection[]>([])
  const [actions, setActions] = useState<Action[]>([])
  const [problem, setProblem] = useState("")
  const [loading, setLoading] = useState(true)
  const [revoking, setRevoking] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      apiRequest<{ url: string; list: Connection[] }>("/agents/connections", { token: true }),
      apiRequest<{ list: Action[] }>("/agents/activity", { token: true }),
    ]).then(([access, activity]) => {
      setUrl(access.url)
      setConnections(access.list)
      setActions(activity.list)
    }).catch(error => setProblem(error instanceof ApiError && error.status === 404
      ? "La administración con IA no está activada en este servidor."
      : error.message)).finally(() => setLoading(false))
  }, [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Dirección copiada")
    } catch {
      toast.error("No se pudo copiar. Selecciona la dirección y cópiala a mano.")
    }
  }

  const revoke = async (connection: Connection) => {
    setRevoking(connection.connectionId)
    try {
      await apiRequest(`/agents/connections/${connection.connectionId}`, { method: "DELETE", token: true })
      setConnections(list => list.filter(c => c.connectionId !== connection.connectionId))
      toast.success(`${connection.clientName} ya no tiene acceso`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo desconectar")
    } finally {
      setRevoking(null)
    }
  }

  if (loading) return <p className="text-muted-foreground">Cargando...</p>
  if (problem) return <p role="alert" className="text-muted-foreground">{problem}</p>

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bot className="h-5 w-5 text-accent" />Administrar con IA</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            En Claude, abre Configuración → Conectores → Agregar conector personalizado y pega esta dirección.
          </p>
          <div className="flex gap-2">
            <Input readOnly value={url} aria-label="Dirección del conector" className="font-mono text-sm" onFocus={e => e.target.select()} />
            <Button variant="outline" onClick={copy}><Copy className="h-4 w-4" />Copiar</Button>
          </div>
          <h3 className="font-medium">Tus conexiones</h3>
          {connections.length === 0 && <p className="text-sm text-muted-foreground">Ninguna IA tiene acceso.</p>}
          <ul className="space-y-2">
            {connections.map(c => (
              <li key={c.connectionId} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.clientName}</p>
                  <p className="text-sm text-muted-foreground">Último uso: {when(c.lastUsedAt)}</p>
                </div>
                <Button variant="outline" size="sm" disabled={revoking === c.connectionId} onClick={() => revoke(c)}
                  aria-label={`Desconectar ${c.clientName}`}>
                  <Unplug className="h-4 w-4" />Desconectar
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Actividad de IA</CardTitle></CardHeader>
        <CardContent>
          {actions.length === 0 && <p className="text-sm text-muted-foreground">Todavía no hay cambios hechos con IA.</p>}
          <ul className="divide-y">
            {actions.map((a, i) => (
              <li key={i} className="py-3 text-sm first:pt-0">
                <p className="break-words"><span className="font-medium">{a.action}</span>{a.target && ` · ${a.target}`}</p>
                <p className={a.result.startsWith("Falló") ? "break-words text-danger" : "text-muted-foreground"}>{a.result}</p>
                <p className="text-muted-foreground">{a.username} con {a.clientName}, {when(a.at)}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
