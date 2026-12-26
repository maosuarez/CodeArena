/** Colores que un equipo puede elegir. `value` es lo que se guarda. */
export const TEAM_COLORS = [
  { name: "Azul", value: "blue", dot: "bg-team-blue", row: "border-l-team-blue bg-linear-to-r from-team-blue/20 to-team-blue/5", tint: "border-team-blue/50 bg-team-blue/15" },
  { name: "Verde", value: "green", dot: "bg-team-green", row: "border-l-team-green bg-linear-to-r from-team-green/20 to-team-green/5", tint: "border-team-green/50 bg-team-green/15" },
  { name: "Rojo", value: "red", dot: "bg-team-red", row: "border-l-team-red bg-linear-to-r from-team-red/20 to-team-red/5", tint: "border-team-red/50 bg-team-red/15" },
  { name: "Púrpura", value: "purple", dot: "bg-team-purple", row: "border-l-team-purple bg-linear-to-r from-team-purple/20 to-team-purple/5", tint: "border-team-purple/50 bg-team-purple/15" },
  { name: "Naranja", value: "orange", dot: "bg-team-orange", row: "border-l-team-orange bg-linear-to-r from-team-orange/20 to-team-orange/5", tint: "border-team-orange/50 bg-team-orange/15" },
  { name: "Rosa", value: "pink", dot: "bg-team-pink", row: "border-l-team-pink bg-linear-to-r from-team-pink/20 to-team-pink/5", tint: "border-team-pink/50 bg-team-pink/15" },
]

export const teamColor = (value: string) => TEAM_COLORS.find(c => c.value === value)
