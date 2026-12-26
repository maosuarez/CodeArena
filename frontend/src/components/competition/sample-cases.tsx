"use client"

import { useEffect, useState } from "react"
import { Check, X } from "lucide-react"
import type { TestCase } from "@/lib/types"

export interface SampleRun {
  passed: boolean
  kind: "accepted" | "wrong" | "time_limit" | "runtime" | "compile"
  message: string
  output: string
}

/** Casos visibles de un problema y, tras probar el código, su resultado. */
export function SampleCases({ samples, hidden, runs, running }: {
  samples: TestCase[]
  hidden: number
  runs: SampleRun[] | null
  running: boolean
}) {
  const [selected, setSelected] = useState(0)
  useEffect(() => {
    // Tras probar, se muestra el primer caso que falla.
    const failed = runs?.findIndex(r => !r.passed) ?? -1
    if (failed >= 0) setSelected(failed)
  }, [runs])

  const index = Math.min(selected, samples.length - 1)
  const run = runs?.[index]
  const passed = runs?.filter(r => r.passed).length ?? 0

  return (
    <section aria-label="Casos de ejemplo" data-testid="samples" className="mx-4 mb-4 shrink-0 rounded-lg border bg-muted/40 text-xs">
      <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5">
        {samples.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={i === index}
            onClick={() => setSelected(i)}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
              i === index ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {runs?.[i] && (runs[i].passed
              ? <Check aria-label="Pasa" className="h-3.5 w-3.5 text-success" />
              : <X aria-label="Falla" className="h-3.5 w-3.5 text-danger" />)}
            Ejemplo {i + 1}
          </button>
        ))}
        <p role="status" className={`ml-auto px-1 ${runs ? (passed === runs.length ? "text-success" : "text-danger") : "text-muted-foreground"}`}>
          {running ? "Probando..." : runs
            ? `Pasa ${passed} de ${runs.length}${passed === runs.length ? ". Ya puedes enviar" : ""}`
            : hidden > 0 ? `Al enviar se revisan ${hidden} más` : "Probar no resta puntos"}
        </p>
      </div>
      <div className="max-h-44 space-y-2 overflow-y-auto p-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Block label="Entrada" text={samples[index].input} />
          <Block label="Salida esperada" text={samples[index].expected} />
        </div>
        {run && run.kind !== "compile" && <Block label="Tu salida" text={run.output} tone={run.passed ? "text-success" : "text-danger"} />}
        {run && !run.passed && run.kind !== "wrong" && <p className="whitespace-pre-wrap font-mono text-danger">{run.message}</p>}
      </div>
    </section>
  )
}

function Block({ label, text, tone = "" }: { label: string; text: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-muted-foreground">{label}</p>
      <pre className={`whitespace-pre-wrap break-words rounded-md bg-background px-2.5 py-1.5 font-mono ${tone}`}>
        {text || <span className="text-muted-foreground">(vacía)</span>}
      </pre>
    </div>
  )
}
