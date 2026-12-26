"use client"

import { Eye, EyeOff } from "lucide-react"
import type { TestCase } from "@/lib/types"
import { MAX_SAMPLES, sampleIndexes, toggleSample } from "@/lib/samples"

/** Encabezado de un caso de prueba, con el botón que lo hace visible al participante. */
export function SampleToggle({ cases, index, onChange }: {
  cases: TestCase[]
  index: number
  onChange: (cases: TestCase[]) => void
}) {
  const visible = sampleIndexes(cases)
  const on = visible.includes(index)
  const blocked = on ? visible.length === 1 : visible.length >= MAX_SAMPLES
  const Icon = on ? Eye : EyeOff
  return (
    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>Entrada {index + 1}</span>
      <button
        type="button"
        aria-pressed={on}
        aria-label={`Caso ${index + 1} visible`}
        disabled={blocked}
        title={blocked ? (on ? "Debe quedar al menos un caso visible" : `Máximo ${MAX_SAMPLES} casos visibles`) : undefined}
        onClick={() => onChange(toggleSample(cases, index))}
        className={`flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors enabled:hover:text-foreground disabled:cursor-not-allowed ${on ? "text-accent" : ""}`}
      >
        <Icon className="h-3 w-3" />
        {on ? "Visible" : "Oculto"}
      </button>
    </div>
  )
}

export function SampleHint({ cases }: { cases: TestCase[] }) {
  const filled = cases.filter(c => c.input.trim() || c.expected.trim())
  const allVisible = filled.length > 0 && sampleIndexes(filled).length === filled.length
  return (
    <p className={`text-xs ${allVisible ? "text-warning" : "text-muted-foreground"}`}>
      {allVisible
        ? "Todos los casos son visibles: agrega alguno oculto para que no se pueda acertar con respuestas fijas."
        : `Los visibles (1 a ${MAX_SAMPLES}) sirven para probar el código antes de enviarlo; fallarlos no resta. Los ocultos validan la solución.`}
    </p>
  )
}
