"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Moon, Sun, Code2, Menu, X, LayoutDashboard, Plus, Home } from "lucide-react"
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
  const { isAuthenticated, setIsAuthenticated, isLoading, currentUser, setCurrentUser } = useAuth()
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
          className="h-10 w-10 px-0 rounded-xl hover:bg-accent/20 transition-all duration-300"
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
    <nav className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/60 shadow-sm">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2 group cursor-pointer">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl brand-gradient shadow-lg group-transition-all duration-300">
              <Code2 className="h-6 w-6 text-white" />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-xl font-bold">
                CodeArena
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-3">
            {!isLoading && isAuthenticated && (
              <>
                {isAdmin ? (
                  <>
                    <Link href="/admin/dashboard">
                      <Button variant="ghost" size="sm" className="rounded-xl hover:bg-muted transition-all">
                        <LayoutDashboard className="mr-2 h-4 w-4" />
                        Dashboard
                      </Button>
                    </Link>
                    <Link href="/admin/create">
                      <Button variant="ghost" size="sm" className="rounded-xl hover:bg-muted transition-all">
                        <Plus className="mr-2 h-4 w-4" />
                        Nueva Competencia
                      </Button>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link href="/">
                      <Button variant="ghost" size="sm" className="rounded-xl hover:bg-muted transition-all">
                        <Home className="mr-2 h-4 w-4" />
                        Inicio
                      </Button>
                    </Link>
                  </>
                )}
              </>
            )}

            <ThemeToggle />

            {!isLoading && (
              !isAuthenticated ? (
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onLoginClick}
                    className="hover:bg-muted transition-all duration-300 rounded-xl px-4"
                  >
                    Iniciar sesión
                  </Button>
                  <Button
                    size="sm"
                    className="brand-gradient shadow-lg transition-all duration-300 rounded-xl px-4"
                    onClick={onRegisterClick}
                  >
                    Registrarse
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="hover:bg-danger/10 transition-all duration-300 rounded-xl px-4 text-danger border-danger/40"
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
              className="h-10 w-10 px-0 rounded-xl hover:bg-accent/20 transition-all duration-300"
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
                {isAdmin ? (
                  <>
                    <Link href="/admin/dashboard" onClick={() => setMobileMenuOpen(false)}>
                      <Button variant="ghost" className="w-full justify-start rounded-xl hover:bg-muted ">
                        <LayoutDashboard className="mr-2 h-4 w-4" />
                        Dashboard
                      </Button>
                    </Link>
                    <Link href="/admin/create" onClick={() => setMobileMenuOpen(false)}>
                      <Button variant="ghost" className="w-full justify-start rounded-xl hover:bg-muted ">
                        <Plus className="mr-2 h-4 w-4" />
                        Nueva Competencia
                      </Button>
                    </Link>
                  </>
                ) : (
                  <Link href="/" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="ghost" className="w-full justify-start rounded-xl hover:bg-muted ">
                      <Home className="mr-2 h-4 w-4" />
                      Inicio
                    </Button>
                  </Link>
                )}
              </>
            )}

            {!isLoading && (
              !isAuthenticated ? (
                <div className="space-y-2">
                  <Button
                    variant="ghost"
                    className="w-full justify-start hover:bg-muted rounded-xl"
                    onClick={() => { setMobileMenuOpen(false); onLoginClick?.() }}
                  >
                    Iniciar sesión
                  </Button>
                  <Button
                    className="w-full justify-start brand-gradient rounded-xl"
                    onClick={() => { setMobileMenuOpen(false); onRegisterClick?.() }}
                  >
                    Registrarse
                  </Button>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  className="w-full justify-start text-danger hover:bg-danger/10 rounded-xl"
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
