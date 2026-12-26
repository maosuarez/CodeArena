import type { TestCase } from "@/lib/types"

// Misma regla que `split_cases` en backend/app/services/testcases.py.
export const MAX_SAMPLES = 3

export function sampleIndexes(cases: TestCase[]): number[] {
  const marked = cases.flatMap((c, i) => (c.sample ? [i] : [])).slice(0, MAX_SAMPLES)
  return marked.length ? marked : cases.length ? [0] : []
}

/** Marca o desmarca un caso; siempre quedan entre uno y tres visibles. */
export function toggleSample(cases: TestCase[], index: number): TestCase[] {
  const current = sampleIndexes(cases)
  const next = current.includes(index) ? current.filter(i => i !== index) : [...current, index]
  if (next.length === 0 || next.length > MAX_SAMPLES) return cases
  return cases.map((c, i) => ({ ...c, sample: next.includes(i) }))
}
