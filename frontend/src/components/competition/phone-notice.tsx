"use client"

import { Copy, Monitor } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

function CopyLink({ path }: { path: string }) {
  return (
    <Button className="brand-gradient" onClick={() => {
      navigator.clipboard.writeText(new URL(path, location.origin).href).then(() => toast.success("Enlace copiado"), () => toast.error("No se pudo copiar"))
    }}>
      <Copy className="h-4 w-4" />Copiar enlace
    </Button>
  )
}

/** Aviso fijo para quien entra desde un celular. */
export function PhoneNotice({ children, path }: { children: React.ReactNode; path?: string }) {
  return (
    <div role="note" className="flex flex-col items-start gap-3 rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
      <p className="flex gap-3"><Monitor aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" /><span>{children}</span></p>
      {path && <CopyLink path={path} />}
    </div>
  )
}

/** Lo que ve quien toca un problema desde un celular. */
export function PhoneProblemDialog({ title, path, onClose }: { title: string | null; path: string; onClose: () => void }) {
  return (
    <Dialog open={title !== null} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="items-center text-center">
          <span aria-hidden="true" className="mb-2 grid h-16 w-16 place-items-center rounded-full brand-gradient"><Monitor className="h-8 w-8" /></span>
          <DialogTitle className="text-balance text-2xl">Resuélvelo en un computador</DialogTitle>
          <DialogDescription className="text-balance text-base">
            «{title}» se escribe, se prueba y se envía desde un computador. Abre allí la competencia con tu misma cuenta.
          </DialogDescription>
        </DialogHeader>
        <p className="text-balance text-center text-sm text-muted-foreground">Desde el celular puedes seguir abriendo puertas del laberinto y ver el ranking.</p>
        <CopyLink path={path} />
      </DialogContent>
    </Dialog>
  )
}
