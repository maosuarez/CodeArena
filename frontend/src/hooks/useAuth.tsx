"use client"

// hooks/useAuth.tsx
import { createContext, useCallback, useContext, useState, useEffect } from "react"
import type React from "react"
import { ApiError, apiRequest } from "@/lib/api"

export interface AuthUser {
  id: string
  username: string
  email: string
  teamCode: string | null
  is_admin: boolean
}

interface AuthContextValue {
  isAuthenticated: boolean
  setIsAuthenticated: React.Dispatch<React.SetStateAction<boolean>>
  /** Verificando la sesión; sigue así mientras el servidor no responda. */
  isLoading: boolean
  /** Hay una sesión guardada, pero no se pudo comprobar. */
  unreachable: boolean
  retry: () => void
  currentUser: AuthUser | null
  setCurrentUser: React.Dispatch<React.SetStateAction<AuthUser | null>>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)

  const [unreachable, setUnreachable] = useState(false)

  const verify = useCallback(async () => {
    const token = localStorage.getItem("token")
    if (!token) {
      setUnreachable(false)
      setIsLoading(false)
      return
    }
    try {
      const user = await apiRequest<AuthUser>("/auth/verify", { method: "GET", token: true })
      setCurrentUser(user)
      setIsAuthenticated(true)
    } catch (error) {
      // Solo un rechazo del servidor cierra la sesión: sin respuesta, se conserva.
      if (!(error instanceof ApiError) || error.status === 0 || error.status === 429 || error.status >= 500) {
        setUnreachable(true)
        return
      }
      localStorage.removeItem("token")
      localStorage.removeItem("auth")
      setIsAuthenticated(false)
      setCurrentUser(null)
    }
    setUnreachable(false)
    setIsLoading(false)
  }, [])

  useEffect(() => {
    localStorage.removeItem("teamCode") // copia de versiones anteriores: manda el servidor
    verify()
  }, [verify])

  useEffect(() => {
    if (!unreachable) return
    const id = setInterval(verify, 5000)
    return () => clearInterval(id)
  }, [unreachable, verify])

  return (
    <AuthContext.Provider value={{ isAuthenticated, setIsAuthenticated, isLoading, unreachable, retry: verify, currentUser, setCurrentUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>")
  }
  return ctx
}
