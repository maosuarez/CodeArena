"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Award, Calendar, CheckCircle, Clipboard, Eye, Play, Puzzle, Trash2, UserMinus, UserPlus, Users } from "lucide-react"
import { LoginModal } from "@/components/auth/login-modal"
import { CreateTeamModal } from "@/components/team/create-team-modal"
import { JoinTeamModal } from "@/components/team/join-team-modal"
import { CompetitionDetailsModal } from "@/components/competition/competition-details-modal"
import { toast } from "sonner"
import { Competition, TeamCode } from "@/lib/types"
import { useTeamCode } from "@/hooks/useTeamCode"
import { useTeamSocket } from "@/hooks/useTeamSocket"
import { useAuth } from "@/hooks/useAuth"
import { usePolling } from "@/hooks/usePolling"
import { apiRequest } from "@/lib/api"
import Link from "next/link"

export default function HomePage() {
  const [loginModalOpen, setLoginModalOpen] = useState(false)
  const [createTeamModalOpen, setCreateTeamModalOpen] = useState(false)
  const [joinTeamModalOpen, setJoinTeamModalOpen] = useState(false)
  const [competitionDetailsOpen, setCompetitionDetailsOpen] = useState(false)
  const [competitionOpen, setCompetitionOpen] = useState<Competition>()
  const [listCompetition, setListCompetition] = useState<Competition[]>([])

  const { teamCode, setTeamCode } = useTeamCode()
  // Id público del equipo: es lo que traen las competencias y los eventos.
  const [teamId, setTeamId] = useState('')
  const { currentUser, isAuthenticated, isLoading } = useAuth()
  const isAdmin = currentUser?.is_admin === true
  const [isTeamCreator, setIsTeamCreator] = useState(false)

  const handleOpen = (sample: Competition) => {
    setCompetitionDetailsOpen(true)
    setCompetitionOpen(sample)
  }

  const handleJoin = async(compet: Competition) => {
    try {

      if (!teamCode){
        toast.error('Primero crea un equipo o únete a uno')
        return
      }

      const joined = await apiRequest<{ teamId: string }>('/competition/join', {
        method: 'POST',
        body: {
          teamCode: teamCode,
          competitionId: compet.id
        },
        token: true
      })
      toast.success('Tu equipo quedó inscrito')
      // Update local competition list so the card reflects "Ya estás inscrito" without a full reload
      setListCompetition(prev =>
        prev.map(c =>
          c.id === compet.id && !(Array.isArray(c.teams) ? c.teams : []).includes(joined.teamId)
            ? { ...c, teams: [...(Array.isArray(c.teams) ? c.teams : []), joined.teamId] }
            : c
        )
      )
    } catch (error) {
      console.error("Error al unirse a la competencia:", error)
      toast.error(error instanceof Error ? error.message : "Error al unirse a la competencia")
    }
  }

  // Cuando cualquier miembro del equipo se inscribe a una competencia, el resto
  // se entera al instante y ve "Ya estás inscrito" sin recargar ni arriesgarse
  // a inscribirse dos veces sin querer.
  useTeamSocket(teamId, (msg) => {
    if (msg.event === "team_joined_competition") {
      const joinedCompetitionId = String(msg.data.competitionId)
      setListCompetition(prev =>
        prev.map(c =>
          c.id === joinedCompetitionId && !(Array.isArray(c.teams) ? c.teams : []).includes(teamId)
            ? { ...c, teams: [...(Array.isArray(c.teams) ? c.teams : []), teamId] }
            : c
        )
      )
    }
    if (msg.event === "team_disbanded") {
      toast.info(
        msg.data.reason === "admin"
          ? "Un administrador eliminó tu equipo"
          : "Tu equipo fue eliminado"
      )
      setTeamCode('')
      setIsTeamCreator(false)
    }
  })

  const handleLeaveTeam = async () => {
    if (!confirm("¿Salir del equipo? Podrás volver a unirte con el código si sigue existiendo.")) return
    try {
      await apiRequest('/teams/delete', {
        method: 'DELETE',
        token: true
      })
    } catch (error) {
      console.error("Error al dejar el equipo:", error)
      toast.error(error instanceof Error ? error.message : "Error al dejar el equipo")
      return
    }
    setTeamCode('')
    setIsTeamCreator(false)
  }

  const handleDisbandTeam = async () => {
    if (!confirm("¿Eliminar la sala por completo? Se expulsará a todos los miembros del equipo.")) return
    if (!confirm("Esta acción es irreversible. ¿Confirmas que quieres eliminar la sala para todos?")) return
    try {
      await apiRequest('/teams/disband', {
        method: 'DELETE',
        token: true
      })
      toast.success("Sala eliminada")
    } catch (error) {
      console.error("Error al eliminar la sala:", error)
      toast.error(error instanceof Error ? error.message : "Error al eliminar la sala")
      return
    }
    setTeamCode('')
    setIsTeamCreator(false)
  }

  function formatTeamCode(code: string): string {
    if (code.length !== 6) return code // Validación básica
    return `${code.slice(0, 3)}-${code.slice(3)}`
  }


  const fetchCompetitions = useCallback(async (silent = false) => {
    try {
      const response = await apiRequest<{ list: Competition[] }>("/competition/all")
      setListCompetition(response.list)
    } catch (error) {
      if (!silent) toast.error(error instanceof Error ? error.message : "Error al cargar competencias")
    }
  }, [])

  useEffect(() => { fetchCompetitions() }, [fetchCompetitions])
  usePolling(() => fetchCompetitions(true), 30_000)

  useEffect(() => {
    setTeamId('')
    setIsTeamCreator(false)
    if (!teamCode || !currentUser) return
    let stale = false
    apiRequest<{ team: TeamCode; teamId: string }>(`/teams/team/${teamCode}`, { method: "GET", token: true })
      .then(res => {
        if (stale) return
        setTeamId(res.teamId)
        setIsTeamCreator(res.team.creatorUsername === currentUser.username)
      })
      .catch(() => {})
    return () => { stale = true }
  }, [teamCode, currentUser])



  const statusBadge = (status: Competition["status"]) => {
    if (status === "active") {
      return (
        <Badge className="bg-success text-success-foreground">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-current opacity-75 animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
          </span>
          En vivo
        </Badge>
      )
    }
    if (status === "completed") return <Badge className="bg-muted text-muted-foreground">Finalizada</Badge>
    return <Badge className="bg-warning/10 text-warning border-warning/30">Próxima</Badge>
  }

  return (
    <div className="container mx-auto px-4 py-8 space-y-10">
      <div className="text-center space-y-4 py-8">
        <h1 className="text-4xl md:text-6xl font-bold text-balance">
          Bienvenido a <span className="text-accent">CodeArena</span>
        </h1>
        <p className="text-xl text-muted-foreground text-balance max-w-2xl mx-auto leading-relaxed">
          Compite en equipos, resuelve problemas de programación y demuestra tus habilidades en tiempo real
        </p>
      </div>

      {!isAdmin && !isLoading && !isAuthenticated && (
        <Card className="max-w-4xl mx-auto">
          <CardContent className="py-4 text-center space-y-4">
            <p className="text-lg font-semibold text-muted-foreground">
              Inicia sesión para crear o unirte a un equipo
            </p>
            <Button className="brand-gradient" onClick={() => setLoginModalOpen(true)}>Iniciar sesión</Button>
          </CardContent>
        </Card>
      )}

      {!isAdmin && isAuthenticated && (
        <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
          {teamCode === "" ? (
            <>
              <Card>
                <CardHeader className="text-center">
                  <Users className="h-10 w-10 mx-auto text-accent" />
                  <CardTitle className="text-2xl">Crear Equipo</CardTitle>
                  <CardDescription>Forma tu equipo y personalízalo con nombre, color y avatar</CardDescription>
                </CardHeader>
                <CardContent className="mt-auto">
                  <Button className="w-full brand-gradient" size="lg" onClick={() => setCreateTeamModalOpen(true)}>
                    <Users className="mr-2 h-4 w-4" />
                    Crear Nuevo Equipo
                  </Button>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="text-center">
                  <UserPlus className="h-10 w-10 mx-auto text-accent" />
                  <CardTitle className="text-2xl">Unirse por Código</CardTitle>
                  <CardDescription>¿Ya tienes un código de equipo? Únete en segundos</CardDescription>
                </CardHeader>
                <CardContent className="mt-auto">
                  <Button variant="outline" className="w-full" size="lg" onClick={() => setJoinTeamModalOpen(true)}>
                    <UserPlus className="mr-2 h-4 w-4" />
                    Unirme al Equipo
                  </Button>
                </CardContent>
              </Card>
            </>
          ) : (
            <>
              <Card>
                <CardHeader className="text-center">
                  <Clipboard className="h-10 w-10 mx-auto text-accent" />
                  <CardTitle className="text-2xl">Tu Código de Equipo</CardTitle>
                  <CardDescription>Compártelo solo con quienes quieras en tu equipo</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-xl font-mono bg-muted px-4 py-2 rounded-md">{formatTeamCode(teamCode)}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(teamCode)
                        toast.success("Código copiado")
                      }}
                    >
                      Copiar
                    </Button>
                  </div>
                  <Button variant="link" size="sm" className="text-accent" onClick={() => setCreateTeamModalOpen(true)}>
                    Crear otro equipo
                  </Button>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="text-center">
                  <UserMinus className="h-10 w-10 mx-auto text-muted-foreground" />
                  <CardTitle className="text-2xl">Salir del Equipo</CardTitle>
                  <CardDescription>No es posible mientras el equipo esté compitiendo</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-center">
                  <Button variant="outline" className="w-full text-danger" size="lg" onClick={handleLeaveTeam}>
                    <UserMinus className="mr-2 h-4 w-4" />
                    Salir del Equipo
                  </Button>
                  {isTeamCreator && (
                    <Button variant="destructive" className="w-full" size="lg" onClick={handleDisbandTeam}>
                      <Trash2 className="mr-2 h-4 w-4" />
                      Eliminar Sala (expulsar a todos)
                    </Button>
                  )}
                  <Button variant="link" size="sm" className="text-accent" onClick={() => setJoinTeamModalOpen(true)}>
                    Unirme a otro equipo
                  </Button>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      <section className="space-y-6">
        <div className="text-center">
          <h2 className="text-3xl font-bold mb-2">Competencias Disponibles</h2>
          <p className="text-muted-foreground">Únete a las competencias activas o próximas</p>
        </div>

        <div className="grid gap-4 max-w-4xl mx-auto">
          {listCompetition.map((competition) => {
            const compDate = new Date(competition.start_time ?? competition.date)
            const joined = !!teamId && competition.teams.includes(teamId)
            const joinable = competition.status === "active" || competition.status === "upcoming"
            return (
              <Card key={competition.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="text-xl">{competition.title}</CardTitle>
                      <CardDescription className="mt-2 text-base">{competition.description}</CardDescription>
                    </div>
                    {statusBadge(competition.status)}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5"><Users className="h-4 w-4" />{competition.teams.length} equipos</span>
                    <span className="flex items-center gap-1.5"><Puzzle className="h-4 w-4" />{competition.problems.length} problemas</span>
                    <span className="flex items-center gap-1.5">
                      <Calendar className="h-4 w-4" />
                      {compDate.toLocaleDateString("es-CO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>

                  <div className="flex gap-2 flex-wrap items-center">
                    {!isAdmin && joined && (
                      <>
                        <Button asChild size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90">
                          <Link href={`/competition/${competition.id}`}><Play className="mr-1 h-4 w-4" />Entrar al torneo</Link>
                        </Button>
                        <span className="flex items-center gap-1.5 text-sm font-medium text-success px-2">
                          <CheckCircle className="h-4 w-4" />
                          Ya estás inscrito
                        </span>
                      </>
                    )}
                    {!isAdmin && !joined && joinable && (
                      <Button size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90" onClick={() => handleJoin(competition)}>
                        <Play className="mr-1 h-4 w-4" />
                        Unirme Ahora
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => handleOpen(competition)}>
                      <Eye className="mr-1 h-4 w-4" />
                      Ver Detalles
                    </Button>
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/ranking/${competition.id}`}><Award className="mr-1 h-4 w-4" />Ver Ranking</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      {/* Modals */}
      <LoginModal open={loginModalOpen} onOpenChange={setLoginModalOpen} />
      <CreateTeamModal open={createTeamModalOpen} onOpenChange={setCreateTeamModalOpen} />
      <JoinTeamModal open={joinTeamModalOpen} onOpenChange={setJoinTeamModalOpen} />
      <CompetitionDetailsModal
        open={competitionDetailsOpen}
        onOpenChange={setCompetitionDetailsOpen}
        competition={competitionOpen}
        isJoined={!isAdmin && !!(competitionOpen && teamId && Array.isArray(competitionOpen.teams) && competitionOpen.teams.includes(teamId))}
        onJoin={isAdmin ? undefined : () => {
          if (competitionOpen) {
            setCompetitionDetailsOpen(false)
            handleJoin(competitionOpen)
          }
        }}
      />
    </div>
  )
}
