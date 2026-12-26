"use client"

import { useCallback } from "react"
import { useAuth } from "@/hooks/useAuth"

/** Código del equipo de la cuenta con sesión iniciada ("" si no tiene). Sale de
 *  `/auth/verify` y no se guarda en el navegador: en un computador compartido
 *  mostraría la invitación del usuario anterior. */
export function useTeamCode() {
  const { currentUser, setCurrentUser } = useAuth()
  const setTeamCode = useCallback(
    (teamCode: string) => setCurrentUser(user => (user ? { ...user, teamCode } : user)),
    [setCurrentUser]
  )
  return { teamCode: currentUser?.teamCode ?? "", setTeamCode }
}
