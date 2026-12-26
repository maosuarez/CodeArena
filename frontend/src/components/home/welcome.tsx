import { ArrowRight, LogIn, Sparkles } from "lucide-react"
import { ArenaMaze } from "@/components/home/maze-art"

const PILL = "group inline-flex h-13 items-center gap-2.5 rounded-full px-7 text-lg font-bold transition-transform duration-200 hover:scale-105 active:scale-95"

/** Presentación para quien aún no inicia sesión. */
export function Welcome({ onRegister, onLogin }: { onRegister: () => void; onLogin: () => void }) {
  return (
    <section className="arena relative overflow-hidden rounded-3xl border px-5 py-16 text-center sm:px-10">
      <ArenaMaze />
      <div className="relative mx-auto max-w-2xl space-y-6">
        <p className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-card px-4 py-2 text-sm font-medium text-accent">
          <Sparkles className="h-4 w-4" />Plataforma de competencias en vivo
        </p>
        <h1 className="text-balance text-4xl font-bold md:text-6xl">Bienvenido a <span className="block text-accent">CodeArena</span></h1>
        <p className="text-balance text-xl leading-relaxed text-muted-foreground">
          Compite en equipo, resuelve problemas de programación y usa tus puntos para abrirte paso por el laberinto.
        </p>
        <div className="flex flex-wrap justify-center gap-4">
          <button type="button" className={`${PILL} brand-gradient shadow-lg shadow-team-purple/40`} onClick={onRegister}>
            Crear cuenta<ArrowRight className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1" />
          </button>
          <button type="button" className={`${PILL} border-2 border-team-purple bg-card hover:bg-team-purple/20`} onClick={onLogin}>
            <LogIn className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-0.5" />Iniciar sesión
          </button>
        </div>
      </div>
    </section>
  )
}
