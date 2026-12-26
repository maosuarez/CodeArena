/** Colores que un equipo puede elegir. `value` es lo que se guarda. */
export const TEAM_COLORS = [
  { name: "Azul", value: "blue", dot: "bg-team-blue", row: "border-l-team-blue" },
  { name: "Verde", value: "green", dot: "bg-team-green", row: "border-l-team-green" },
  { name: "Rojo", value: "red", dot: "bg-team-red", row: "border-l-team-red" },
  { name: "Púrpura", value: "purple", dot: "bg-team-purple", row: "border-l-team-purple" },
  { name: "Naranja", value: "orange", dot: "bg-team-orange", row: "border-l-team-orange" },
  { name: "Rosa", value: "pink", dot: "bg-team-pink", row: "border-l-team-pink" },
]

export const teamColor = (value: string) => TEAM_COLORS.find(c => c.value === value)
