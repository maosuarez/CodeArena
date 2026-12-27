import type { MazeConfig, TeamMazeState } from "@/lib/types"

/** Salas que un equipo ha pisado: la entrada y los dos lados de cada puerta abierta. */
export function visitedRooms(config: MazeConfig, team?: TeamMazeState): Set<string> {
  const opened = new Set(team?.unlockedDoors ?? [])
  const seen = new Set([config.startNodeId, team?.currentNodeId ?? config.startNodeId])
  for (const d of config.doors) if (opened.has(d.id)) seen.add(d.from_node).add(d.to_node)
  return seen
}

/** Vale aunque el equipo haya seguido caminando después de llegar. */
export const reachedGoal = (config: MazeConfig, team?: TeamMazeState) =>
  !!team && !!config.goalNodeId && visitedRooms(config, team).has(config.goalNodeId)
