/** Borradores de código en el navegador, por usuario, competencia, problema y lenguaje. */
const PREFIX = "draft:"

export interface DraftKey {
  userId: string
  competitionId: string
  problemId: string
  languageId: number
}

const keyOf = (k: DraftKey) => `${PREFIX}${k.userId}:${k.competitionId}:${k.problemId}:${k.languageId}`

export function loadDraft(key: DraftKey): string {
  return localStorage.getItem(keyOf(key)) ?? ""
}

export function saveDraft(key: DraftKey, code: string) {
  try {
    if (code) localStorage.setItem(keyOf(key), code)
    else localStorage.removeItem(keyOf(key))
  } catch {
    // Almacenamiento lleno o bloqueado: se sigue sin borrador
  }
}

function removeWhere(prefix: string) {
  Object.keys(localStorage).filter(k => k.startsWith(prefix)).forEach(k => localStorage.removeItem(k))
}

/** Al resolver el problema, en todos los lenguajes. */
export const clearProblemDrafts = (k: Omit<DraftKey, "languageId">) =>
  removeWhere(`${PREFIX}${k.userId}:${k.competitionId}:${k.problemId}:`)

/** Al cerrar sesión a propósito. Si la sesión vence, se conservan. */
export const clearAllDrafts = () => removeWhere(PREFIX)
