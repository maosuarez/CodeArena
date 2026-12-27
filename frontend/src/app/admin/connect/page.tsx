"use client"

import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Bot, Check, ShieldAlert } from "lucide-react"
import { LoginModal } from "@/components/auth/login-modal"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useAuth } from "@/hooks/useAuth"
import { apiRequest } from "@/lib/api"

type Pending = { clientName: string; destination: string; local: boolean }

const ALLOWS = [
  "Ver torneos, ejercicios, soluciones, equipos y el ranking real",
  "Crear y editar torneos, ejercicios y laberintos",
  "Publicar, cerrar, eliminar y revelar resultados, siempre pidiendo confirmación",
]

function Connect() {
  const requestId = useSearchParams().get("request") ?? ""
  const { isAuthenticated, isLoading, currentUser } = useAuth()
  const [loginOpen, setLoginOpen] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState(requestId ? "" : "Esta página se abre desde Claude, al agregar el conector.")
  const [sending, setSending] = useState(false)
  const isAdmin = isAuthenticated && !!currentUser?.is_admin

  useEffect(() => {
    if (!isAdmin || !requestId) return
    apiRequest<Pending>(`/agents/requests/${encodeURIComponent(requestId)}`, { token: true })
      .then(setPending).catch(e => setError(e.message))
  }, [isAdmin, requestId])

  const answer = async (decision: "approve" | "deny") => {
    setSending(true)
    try {
      const { redirect } = await apiRequest<{ redirect: string }>(
        `/agents/requests/${encodeURIComponent(requestId)}/${decision}`, { method: "POST", token: true })
      window.location.assign(redirect)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo responder la solicitud")
      setSending(false)
    }
  }

  let body
  if (error) body = <p role="alert">{error}</p>
  else if (isLoading) body = <p className="text-muted-foreground">Comprobando tu sesión...</p>
  else if (!isAuthenticated) body = (
    <>
      <p>Una aplicación quiere administrar CodeArena. Inicia sesión como administrador para decidir.</p>
      <Button className="w-full" onClick={() => setLoginOpen(true)}>Iniciar sesión</Button>
    </>
  )
  else if (!isAdmin) body = <p role="alert">Solo un administrador puede conectar una IA. Tu cuenta no tiene ese permiso.</p>
  else if (!pending) body = <p className="text-muted-foreground">Cargando la solicitud...</p>
  else body = (
    <>
      <p>
        <strong className="break-words">{pending.clientName}</strong> quiere administrar CodeArena en tu nombre. El acceso se entregará
        a <strong className="break-words">{pending.local ? "una aplicación de este computador" : pending.destination}</strong>.
      </p>
      <ul className="space-y-2">
        {ALLOWS.map(text => (
          <li key={text} className="flex gap-2"><Check aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-success" />{text}</li>
        ))}
      </ul>
      <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
        <ShieldAlert aria-hidden="true" className="h-5 w-5 shrink-0 text-warning" />
        <p>
          Los ejercicios, las soluciones y los nombres de los equipos que consultes pasarán por esa IA. Autoriza solo si acabas de
          iniciar tú esta conexión. Puedes retirarla cuando quieras desde el panel.
        </p>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button variant="outline" className="flex-1" disabled={sending} onClick={() => answer("deny")}>Rechazar</Button>
        <Button className="flex-1" disabled={sending} onClick={() => answer("approve")}>Autorizar</Button>
      </div>
    </>
  )

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl"><Bot aria-hidden="true" className="h-6 w-6 text-accent" />Conectar una IA</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">{body}</CardContent>
      </Card>
      <LoginModal open={loginOpen} onOpenChange={setLoginOpen} />
    </main>
  )
}

export default function ConnectPage() {
  return <Suspense><Connect /></Suspense>
}
