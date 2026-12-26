import type { ScoringPolicy } from "@/lib/types"

/** Los mismos valores que usa el backend (models_entity/competition.py). */
export const DEFAULT_POLICY: ScoringPolicy = { orderStep: 5, orderFloor: 50, failPenalty: null, minShare: 30 }

/** Puntaje fijo expresado como política, para apagarla en una competencia que ya la tenía. */
export const FIXED_POLICY: ScoringPolicy = { orderStep: 0, orderFloor: 100, failPenalty: 0, minShare: 100 }

export const isVariable = (policy?: ScoringPolicy | null): policy is ScoringPolicy =>
  !!policy && (policy.orderStep > 0 || policy.failPenalty !== 0)

export const failPenaltyOf = (policy: ScoringPolicy, easyPoints: number) => policy.failPenalty ?? easyPoints / 10

/** Igual que `problem_points` en services/scoring.py. */
export function pointsFor(base: number, easyPoints: number, policy: ScoringPolicy, solvedBefore: number, failures: number): number {
  const share = Math.max(policy.orderFloor, 100 - policy.orderStep * solvedBefore)
  const value = base * share - failPenaltyOf(policy, easyPoints) * 100 * failures
  return Math.floor((Math.max(base * policy.minShare, value) + 50) / 100)
}
