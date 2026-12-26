"use client"

import { useRef } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Confetti } from "@/components/competition/confetti"

export const MEDALS = ["🥇", "🥈", "🥉"]

/** "1 h 12 min" */
function duration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60)), h = Math.floor(minutes / 60)
  return h ? `${h} h ${minutes % 60} min` : `${minutes} min`
}

/** Celebración para el equipo que pisa la meta. Se cierra a mano: puede aparecer
 *  mientras alguien escribe código. */
export function GoalCelebration({ open, onClose, avatar, teamName, place, seconds, secret }: {
  open: boolean
  onClose: () => void
  avatar: string
  teamName: string
  /** 0 si aún no se conoce. */
  place: number
  /** Desde el inicio de la competencia. */
  seconds: number | null
  /** Ranking congelado: el puesto no se dice. */
  secret: boolean
}) {
  const content = useRef<HTMLDivElement>(null)
  const before = useRef<HTMLElement | null>(null)
  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose() }}>
      <DialogContent
        ref={content}
        tabIndex={-1}
        showCloseButton={false}
        className="arena gap-0 overflow-hidden px-6 py-10 text-center outline-none sm:max-w-xl"
        // El foco va a la ventana y no al botón: una tecla de quien estaba escribiendo la cerraría.
        onOpenAutoFocus={e => { e.preventDefault(); before.current = document.activeElement as HTMLElement | null; content.current?.focus() }}
        // Sin un botón que la abra, Radix no sabe a dónde devolverlo.
        onCloseAutoFocus={e => { e.preventDefault(); before.current?.focus() }}
        onInteractOutside={e => e.preventDefault()}
      >
        <Confetti />
        <div aria-hidden="true" className="goal-pop relative mx-auto grid h-28 w-28 place-items-center rounded-full gold-gradient text-6xl shadow-xl">{avatar || "🚀"}</div>
        <DialogTitle className="relative mt-6 text-balance text-4xl font-bold sm:text-5xl">¡Llegaron a la meta!</DialogTitle>
        <DialogDescription asChild>
          <div className="relative mt-3 space-y-5 text-lg text-muted-foreground">
            <p><span className="font-semibold text-foreground">{teamName}</span> encontró la salida del laberinto{seconds !== null && !secret && ` en ${duration(seconds)}`}.</p>
            {secret ? (
              <p className="mx-auto max-w-sm rounded-xl border border-accent/40 bg-card px-5 py-3 text-foreground">❄️ El ranking está congelado. Su puesto se conocerá en la premiación.</p>
            ) : place > 0 && (
              <p className="mx-auto flex w-fit items-center gap-3 rounded-xl gold-tint border bg-card px-5 py-3 text-xl sm:px-6 sm:text-2xl font-bold text-foreground">
                <span aria-hidden="true" className="text-4xl">{MEDALS[place - 1]}</span>Puesto {place} del podio
              </p>
            )}
          </div>
        </DialogDescription>
        <Button size="lg" className="relative mx-auto mt-8 brand-gradient" onClick={onClose}>Seguir en la competencia</Button>
      </DialogContent>
    </Dialog>
  )
}
