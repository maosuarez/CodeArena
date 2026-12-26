"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Moon, Sun, Code2, Menu, X, LayoutDashboard, Plus, Sparkles } from "lucide-react"
import { useTheme } from "next-themes"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

import { useAuth } from "@/hooks/useAuth"
import { clearAllDrafts } from "@/lib/drafts"

interface NavbarProps {
  onLoginClick?: () => void
  onRegisterClick?: () => void
}

export function Navbar({ onLoginClick, onRegisterClick }: NavbarProps) {
  const { setTheme } = useTheme()
  const { isAuthenticated, setIsAuthenticated, isLoading, unreachable, currentUser, setCurrentUser } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const isAdmin = currentUser?.is_admin === true

  const logout = () => {
    clearAllDrafts()
    localStorage.removeItem("token")
    localStorage.removeItem("auth")
    setIsAuthenticated(false)
    setCurrentUser(null)
  }

  const ThemeToggle = ({ size = "sm" }: { size?: "sm" | "default" }) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          className="h-10 w-10 px-0 rounded-xl hover:bg-accent/20 hover:scale-110 transition-all duration-300"
        >
          <Sun className="h-5 w-5 rotate-0 scale-100 transition-all duration-500 dark:-rotate-90 dark:scale-0 text-warning" />
          <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all duration-500 dark:rotate-0 dark:scale-100 text-accent" />
          <span className="sr-only">Cambiar tema</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="animate-in slide-in-from-top-2 shadow-xl border-0 bg-background/95 backdrop-blur-xl"
      >
        <DropdownMenuItem
          onClick={() => setTheme("light")}
          className="hover:bg-warning/10 transition-colors cursor-pointer"
        >
          <Sun className="h-4 w-4 mr-2 text-warning" />
          Modo claro
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("dark")}
          className="hover:bg-accent/10 transition-colors cursor-pointer"
        >
          <Moon className="h-4 w-4 mr-2 text-accent" />
          Modo oscuro
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setTheme("system")}
          className="hover:bg-muted transition-colors cursor-pointer"
        >
          <Code2 className="h-4 w-4 mr-2 text-muted-foreground" />
          Sistema
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-background/85 backdrop-blur-xl">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link href="/" aria-label="CodeArena, ir al inicio" className="group flex cursor-pointer items-center gap-2 transition-transform duration-150 active:scale-95">
            <div className="brand-gradient flex h-10 w-10 items-center justify-center rounded-xl shadow-lg transition-all duration-300 group-hover:scale-110 group-hover:shadow-xl group-hover:shadow-accent/40 group-focus-visible:scale-110">
              <Code2 className="h-6 w-6 text-white transition-transform duration-300 group-hover:rotate-12 group-active:-rotate-12" />
            </div>
            <div className="flex items-center gap-1">
              <span className="logo-text text-xl font-bold">CodeArena</span>
              <Sparkles className="h-4 w-4 text-accent opacity-0 transition-opacity duration-300 group-hover:animate-pulse group-hover:opacity-100" />
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-3">
            {!isLoading && isAuthenticated && (
              <>
                {isAdmin && (
                  <>
                    <Link href="/admin/dashboard">
                      <Button variant="ghost" size="sm" className="rounded-xl hover:bg-muted hover:scale-105 transition-all duration-300">
                        <LayoutDashboard className="mr-2 h-4 w-4" />
                        Dashboard
                      </Button>
                    </Link>
                    <Link href="/admin/create">
                      <Button variant="ghost" size="sm" className="rounded-xl hover:bg-muted hover:scale-105 transition-all duration-300">
                        <Plus className="mr-2 h-4 w-4" />
                        Nueva Competencia
                      </Button>
                    </Link>
                  </>
                )}
              </>
            )}

            {isLoading && (
              <span role="status" className="text-sm text-muted-foreground">{unreachable ? "Sin conexión" : "Recuperando tu sesión…"}</span>
            )}

            <ThemeToggle />

            {currentUser && <span className="max-w-40 truncate text-sm text-muted-foreground">{currentUser.username}</span>}

            {!isLoading && (
              !isAuthenticated ? (
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onLoginClick}
                    className="hover:bg-muted hover:scale-105 transition-all duration-300 rounded-xl px-4"
                  >
                    Iniciar sesión
                  </Button>
                  <Button
                    size="sm"
                    className="brand-gradient rounded-xl px-4 shadow-lg transition-all duration-300 hover:scale-105 hover:shadow-xl"
                    onClick={onRegisterClick}
                  >
                    Registrarse
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl border-danger/60 px-4 text-danger transition-all duration-300 hover:scale-105 hover:bg-danger/10 hover:text-danger"
                  onClick={logout}
                >
                  Cerrar sesión
                </Button>
              )
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden">
            <Button
              variant="ghost"
              size="sm"
              className="h-10 w-10 px-0 rounded-xl hover:bg-accent/20 hover:scale-110 transition-all duration-300"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              <div className="relative">
                <Menu
                  className={`h-5 w-5 transition-all duration-300 ${mobileMenuOpen ? "rotate-90 scale-0" : "rotate-0 scale-100"}`}
                />
                <X
                  className={`absolute inset-0 h-5 w-5 transition-all duration-300 ${mobileMenuOpen ? "rotate-0 scale-100" : "-rotate-90 scale-0"}`}
                />
              </div>
              <span className="sr-only">Abrir menú</span>
            </Button>
          </div>
        </div>

        {/* Mobile Menu */}
        <div
          className={`md:hidden overflow-hidden transition-all duration-300 ease-in-out ${
            mobileMenuOpen ? "max-h-80 opacity-100 border-t border-border/40" : "max-h-0 opacity-0"
          }`}
        >
          <div className="py-4 space-y-2 animate-in slide-in-from-top-2">
            {!isLoading && isAuthenticated && (
              <>
                {isAdmin && (
                  <>
                    <Link href="/admin/dashboard" onClick={() => setMobileMenuOpen(false)}>
                      <Button variant="ghost" className="w-full justify-start rounded-lg hover:bg-muted ">
                        <LayoutDashboard className="mr-2 h-4 w-4" />
                        Dashboard
                      </Button>
                    </Link>
                    <Link href="/admin/create" onClick={() => setMobileMenuOpen(false)}>
                      <Button variant="ghost" className="w-full justify-start rounded-lg hover:bg-muted ">
                        <Plus className="mr-2 h-4 w-4" />
                        Nueva Competencia
                      </Button>
                    </Link>
                  </>
                )}
              </>
            )}

            {!isLoading && (
              !isAuthenticated ? (
                <div className="space-y-2">
                  <Button
                    variant="ghost"
                    className="w-full justify-start hover:bg-muted rounded-lg"
                    onClick={() => { setMobileMenuOpen(false); onLoginClick?.() }}
                  >
                    Iniciar sesión
                  </Button>
                  <Button
                    className="w-full justify-start brand-gradient rounded-lg"
                    onClick={() => { setMobileMenuOpen(false); onRegisterClick?.() }}
                  >
                    Registrarse
                  </Button>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  className="w-full justify-start text-danger hover:bg-danger/10 rounded-lg"
                  onClick={logout}
                >
                  Cerrar sesión
                </Button>
              )
            )}

            <div className="flex items-center justify-between pt-3 border-t border-border/40">
              <span className="text-sm text-muted-foreground font-medium">Tema</span>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </div>
    </nav>
  )
}
