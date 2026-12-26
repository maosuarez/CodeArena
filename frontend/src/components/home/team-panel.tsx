"use client"

import { Clipboard, Trash2, UserMinus, UserPlus, Users, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import type { TeamCode } from "@/lib/types"

type Tone = "blue" | "green" | "purple" | "red"

/** Tarjeta de acción con color propio, que se levanta al pasar el cursor. */
function ActionCard({ tone, icon: Icon, title, description, children }: {
  tone: Tone
  icon: LucideIcon
  title: string
  description: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section
      data-tone={tone}
      aria-label={title}
      className="tone-card group flex animate-in flex-col items-center gap-5 rounded-xl border p-6 text-center fade-in slide-in-from-bottom-3 duration-500"
    >
      <div className="tone-gradient grid h-16 w-16 place-items-center rounded-full shadow-lg transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
        <Icon className="h-8 w-8" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-2xl font-bold">{title}</h2>
        <div className="text-balance text-muted-foreground">{description}</div>
      </div>
      <div className="mt-auto w-full space-y-3">{children}</div>
    </section>
  )
}

const PRIMARY = "tone-gradient w-full shadow-lg transition-transform duration-300 hover:scale-[1.02]"
const GRID = "mx-auto grid max-w-4xl gap-6 md:grid-cols-2"

export function NoTeamCards({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  return (
    <div className={GRID}>
      <ActionCard tone="blue" icon={Users} title="Crear Equipo" description="Forma tu equipo y personalízalo con nombre, color y avatar únicos">
        <Button size="lg" className={PRIMARY} onClick={onCreate}><Users className="h-4 w-4" />Crear Nuevo Equipo</Button>
      </ActionCard>
      <ActionCard tone="green" icon={UserPlus} title="Unirse por Código" description="¿Ya tienes un código de equipo? Únete en segundos">
        <Button size="lg" className={PRIMARY} onClick={onJoin}><UserPlus className="h-4 w-4" />Unirme al Equipo</Button>
      </ActionCard>
    </div>
  )
}

const listNames = (names: string[]) => new Intl.ListFormat("es", { type: "conjunction" }).format(names)

export function TeamCards({ code, team, members, isCreator, onCreate, onJoin, onLeave, onDisband }: {
  code: string
  team: TeamCode | null
  members: string[]
  isCreator: boolean
  onCreate: () => void
  onJoin: () => void
  onLeave: () => void
  onDisband: () => void
}) {
  const free = team ? team.maxMembers - members.length : 0
  return (
    <div className={GRID}>
      <ActionCard tone="purple" icon={Clipboard} title="Tu Código de Equipo" description="Comparte este código para que otros se unan a tu equipo">
        <div className="flex items-center justify-center gap-2">
          <span className="rounded-md bg-muted px-4 py-2 font-mono text-2xl font-bold tracking-wide shadow-inner">
            {code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code}
          </span>
          <Button variant="outline" onClick={() => {
            navigator.clipboard.writeText(code).then(() => toast.success("Código copiado"), () => toast.error("No se pudo copiar"))
          }}>Copiar</Button>
        </div>
        <Button variant="link" size="sm" className="text-accent" onClick={onCreate}>Crear otro equipo</Button>
      </ActionCard>
      <ActionCard
        tone="red"
        icon={UserMinus}
        title="Salir del Equipo"
        description={team ? (
          <>
            Estás en <span className="font-semibold text-foreground">{team.avatar} {team.teamName}</span> con {members.length > 1 ? listNames(members) : "nadie más todavía"}
            {free > 0 && `. ${free === 1 ? "Queda 1 cupo" : `Quedan ${free} cupos`}`}
          </>
        ) : "Cargando tu equipo…"}
      >
        <Button size="lg" className={PRIMARY} onClick={onLeave}><UserMinus className="h-4 w-4" />Salir del Equipo</Button>
        {isCreator && (
          <Button size="lg" variant="outline" className="w-full text-danger" onClick={onDisband}><Trash2 className="h-4 w-4" />Eliminar equipo (expulsar a todos)</Button>
        )}
        <Button variant="link" size="sm" className="text-success" onClick={onJoin}>Unirme a otro equipo</Button>
      </ActionCard>
    </div>
  )
}
