export type Difficulty = "easy" | "medium" | "hard"

const LABELS: Record<Difficulty, string> = { easy: "Fácil", medium: "Medio", hard: "Difícil" }

const CLASSES: Record<Difficulty, string> = {
  easy: "text-difficulty-easy border-difficulty-easy/30 bg-difficulty-easy/10",
  medium: "text-difficulty-medium border-difficulty-medium/30 bg-difficulty-medium/10",
  hard: "text-difficulty-hard border-difficulty-hard/30 bg-difficulty-hard/10",
}

export const difficultyLabel = (d: string) => LABELS[d as Difficulty] ?? d
export const difficultyClass = (d: string) => CLASSES[d as Difficulty] ?? "text-muted-foreground"
