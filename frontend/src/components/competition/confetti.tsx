import type { CSSProperties } from "react"

const COLORS = ["var(--team-blue)", "var(--team-pink)", "var(--team-green)", "var(--team-orange)", "var(--team-purple)", "var(--color-gold)"]

/** Papelitos que caen una vez. Cada medida usa un paso distinto: parecen al azar,
 *  pero no cambian entre renders. Con movimiento reducido no aparecen. */
export function Confetti({ count = 70 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">
      {Array.from({ length: count }, (_, i) => {
        const spread = (i * 0.618) % 1, other = (i * i * 0.4142 + 0.17) % 1, speed = (i * i * 0.7321) % 1
        return (
          <span
            key={i}
            className="confetti absolute top-0 h-3 w-2 rounded-[2px]"
            style={{
              left: `${spread * 100}%`, background: COLORS[i % COLORS.length],
              animationDelay: `${other * 900}ms`, animationDuration: `${2200 + speed * 1800}ms`,
              "--drift": `${(other - 0.5) * 220}px`, "--turn": `${360 + speed * 720}deg`,
            } as CSSProperties}
          />
        )
      })}
    </div>
  )
}
