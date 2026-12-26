"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { DEFAULT_POLICY, failPenaltyOf, pointsFor } from "@/lib/scoring"
import type { ScoringPolicy } from "@/lib/types"

interface Props {
  /** null = puntaje fijo */
  policy: ScoringPolicy | null
  onPolicyChange: (policy: ScoringPolicy | null) => void
  scoring: { easy: number; medium: number; hard: number }
  /** null = lo decide el servidor (30 min, o 0 si la competencia es muy corta) */
  freezeMinutes: number | null
  onFreezeChange: (minutes: number | null) => void
}

export function ScoringPolicyFields({ policy, onPolicyChange, scoring, freezeMinutes, onFreezeChange }: Props) {
  const field = (id: keyof ScoringPolicy, label: string, value: number, max?: number) => (
    <div className="space-y-2">
      <Label htmlFor={`policy-${id}`}>{label}</Label>
      <Input
        id={`policy-${id}`}
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={e => policy && onPolicyChange({ ...policy, [id]: Number(e.target.value) })}
      />
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <Switch
          id="variable-scoring"
          checked={!!policy}
          onCheckedChange={on => onPolicyChange(on ? DEFAULT_POLICY : null)}
        />
        <div>
          <Label htmlFor="variable-scoring">Puntaje variable</Label>
          <p className="text-sm text-muted-foreground mt-1">
            Resolver antes vale más y cada fallo resta. No restan los errores de compilación ni fallar el primer caso.
          </p>
        </div>
      </div>
      {policy && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {field("orderStep", "Baja por equipo (%)", policy.orderStep, 100)}
            {field("orderFloor", "Mínimo por orden (%)", policy.orderFloor, 100)}
            {field("failPenalty", "Resta por fallo (pts)", failPenaltyOf(policy, scoring.easy))}
            {field("minShare", "Garantizado (%)", policy.minShare, 100)}
          </div>
          <p className="text-sm text-muted-foreground">
            Ejemplo con un problema difícil de {scoring.hard}: el primer equipo gana{" "}
            {pointsFor(scoring.hard, scoring.easy, policy, 0, 0)}, el quinto{" "}
            {pointsFor(scoring.hard, scoring.easy, policy, 4, 0)}, y el quinto con dos fallos{" "}
            {pointsFor(scoring.hard, scoring.easy, policy, 4, 2)}.
          </p>
        </>
      )}
      <div className="space-y-2 max-w-xs">
        <Label htmlFor="freeze-minutes">Congelar el ranking (últimos minutos)</Label>
        <Input
          id="freeze-minutes"
          type="number"
          min={0}
          value={freezeMinutes ?? ""}
          placeholder="Automático: 30"
          onChange={e => onFreezeChange(e.target.value === "" ? null : Number(e.target.value))}
        />
        <p className="text-xs text-muted-foreground">
          0 para no congelar. Al terminar, revelas el resultado desde el panel.
        </p>
      </div>
    </div>
  )
}
