"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Play } from "lucide-react"
import { FinishedRow, LiveCard, UpcomingCard } from "@/components/home/competition-card"
import { Welcome } from "@/components/home/welcome"
import { HomeSkeleton, LiveHero } from "@/components/home/live-hero"
import { NoTeamCards, TeamCards } from "@/components/home/team-panel"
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
  const [loginTab, setLoginTab] = useState<"login" | "register">("login")
  const openLogin = (tab: "login" | "register") => {
    setLoginTab(tab)
    setLoginModalOpen(true)
  }
  const [createTeamModalOpen, setCreateTeamModalOpen] = useState(false)
  const [joinTeamModalOpen, setJoinTeamModalOpen] = useState(false)
  const [competitionDetailsOpen, setCompetitionDetailsOpen] = useState(false)
  const [competitionOpen, setCompetitionOpen] = useState<Competition>()
  const [listCompetition, setListCompetition] = useState<Competition[]>([])
  const [listLoaded, setListLoaded] = useState(false)

  const { teamCode, setTeamCode } = useTeamCode()
  // Id público del equipo: es lo que traen las competencias y los eventos.
  const [teamId, setTeamId] = useState('')
  const { currentUser, isAuthenticated, isLoading } = useAuth()
  const isAdmin = currentUser?.is_admin === true
  const [team, setTeam] = useState<TeamCode | null>(null)
  const [members, setMembers] = useState<string[]>([])
  const isTeamCreator = !!team && team.creatorUsername === currentUser?.username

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
  }

  const handleDisbandTeam = async () => {
    if (!confirm("¿Eliminar el equipo por completo? Se expulsará a todos los miembros del equipo.")) return
    if (!confirm("Esta acción es irreversible. ¿Confirmas que quieres eliminar el equipo para todos?")) return
    try {
      await apiRequest('/teams/disband', {
        method: 'DELETE',
        token: true
      })
      toast.success("Equipo eliminado")
    } catch (error) {
      console.error("Error al eliminar el equipo:", error)
      toast.error(error instanceof Error ? error.message : "Error al eliminar el equipo")
      return
    }
    setTeamCode('')
  }

  const fetchCompetitions = useCallback(async (silent = false) => {
    try {
      const response = await apiRequest<{ list: Competition[] }>("/competition/all")
      setListCompetition(response.list)
      setListLoaded(true)
    } catch (error) {
      if (!silent) toast.error(error instanceof Error ? error.message : "Error al cargar competencias")
    }
  }, [])

  useEffect(() => { fetchCompetitions() }, [fetchCompetitions])
  usePolling(() => fetchCompetitions(true), 30_000)

  // Equipo cuyos datos ya se pidieron, con o sin éxito.
  const [teamSettled, setTeamSettled] = useState("")
  const latestCode = useRef(teamCode)
  latestCode.current = teamCode
  const loadTeam = useCallback(async () => {
    if (!teamCode) return
    try {
      const res = await apiRequest<{ team: TeamCode; teamId: string; members: { username: string }[] }>(`/teams/team/${teamCode}`, { token: true })
      if (latestCode.current !== teamCode) return
      setTeamId(res.teamId)
      setTeam(res.team)
      setMembers(res.members.map(m => m.username))
    } catch {
      // Queda sin datos del equipo hasta la próxima consulta.
    } finally {
      if (latestCode.current === teamCode) setTeamSettled(teamCode)
    }
  }, [teamCode])

  useEffect(() => {
    setTeamId("")
    setTeam(null)
    setMembers([])
    setTeamSettled("")
    loadTeam()
  }, [loadTeam])
  usePolling(loadTeam, 30_000)

  const joined = (c: Competition) => !!teamId && c.teams.includes(teamId)
  const live = listCompetition.filter(c => c.status === "active")
  const hero = live.find(joined) ?? live[0]
  const showHero = isAuthenticated && hero && (isAdmin || !!teamCode)
  const otherLive = showHero ? live.filter(c => c !== hero) : live
  const upcoming = listCompetition.filter(c => c.status === "upcoming" || c.status === "inactive")
  const finished = listCompetition.filter(c => c.status === "completed")

  // Hasta saber de quién es el equipo no se ofrece inscribirlo: podría estarlo ya.
  const canEnroll = (c: Competition) => isAuthenticated && !isAdmin && (!teamCode || !!teamId) && !joined(c) && (c.status === "active" || c.status === "upcoming")

  const actions = (c: Competition) => (
    <>
      {!isAdmin && joined(c) && c.status !== "completed" && (
        <Button asChild className="brand-gradient"><Link href={`/competition/${c.id}`}><Play className="h-4 w-4" />Entrar</Link></Button>
      )}
      {canEnroll(c) && teamCode && (
        <Button data-tone={c.status === "active" ? "green" : "sky"} className="tone-gradient" onClick={() => handleJoin(c)}><Play className="h-4 w-4" />Inscribir equipo</Button>
      )}
      {(c.status === "active" || c.status === "completed") && (
        <Button asChild variant="outline"><Link href={`/ranking/${c.id}`}>{c.status === "completed" ? "Ver resultados" : "Ver ranking"}</Link></Button>
      )}
      <Button variant={c.status === "completed" ? "ghost" : "outline"} onClick={() => handleOpen(c)}>Ver detalles</Button>
    </>
  )

  return (
    <div className="container mx-auto max-w-6xl space-y-8 px-4 py-8">
      {isLoading || (isAuthenticated && (!listLoaded || teamSettled !== teamCode)) ? <HomeSkeleton /> : (
        <>
          {!isAuthenticated && (
            <Welcome onRegister={() => openLogin("register")} onLogin={() => openLogin("login")} />
          )}

          {isAuthenticated && !isAdmin && !teamCode && (
            <NoTeamCards onCreate={() => setCreateTeamModalOpen(true)} onJoin={() => setJoinTeamModalOpen(true)} />
          )}

          {showHero && (
            <LiveHero key={hero.id} competition={hero} teamDocId={team?.id ?? ""} onEnd={() => fetchCompetitions(true)}>
              {isAdmin ? (
                <Button asChild size="lg" className="brand-gradient"><Link href="/admin/dashboard">Administrar</Link></Button>
              ) : joined(hero) ? (
                <Button asChild size="lg" className="brand-gradient"><Link href={`/competition/${hero.id}`}>Entrar a la competencia</Link></Button>
              ) : canEnroll(hero) ? (
                <Button size="lg" className="brand-gradient" onClick={() => handleJoin(hero)}>Inscribir equipo</Button>
              ) : null}
              {!joined(hero) && <Button size="lg" variant="outline" onClick={() => handleOpen(hero)}>Ver detalles</Button>}
            </LiveHero>
          )}

          {isAuthenticated && !isAdmin && teamCode && (
            <TeamCards
              code={teamCode} team={team} members={members} isCreator={isTeamCreator}
              onCreate={() => setCreateTeamModalOpen(true)} onJoin={() => setJoinTeamModalOpen(true)}
              onLeave={handleLeaveTeam} onDisband={handleDisbandTeam}
            />
          )}

          {otherLive.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-2xl font-bold"><span aria-hidden="true">🔥</span> En vivo ahora</h2>
              <ul className="grid gap-5">
                {otherLive.map((c, i) => <LiveCard key={c.id} competition={c} joined={!isAdmin && joined(c)} index={i}>{actions(c)}</LiveCard>)}
              </ul>
            </section>
          )}
          {upcoming.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-2xl font-bold"><span aria-hidden="true">⏳</span> Próximas</h2>
              <ul className="grid gap-5 md:grid-cols-2">
                {upcoming.map(c => <UpcomingCard key={c.id} competition={c} joined={!isAdmin && joined(c)}>{actions(c)}</UpcomingCard>)}
              </ul>
            </section>
          )}
          {finished.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-muted-foreground">Finalizadas</h2>
              <ul className="divide-y rounded-xl border">
                {finished.map(c => <FinishedRow key={c.id} competition={c}>{actions(c)}</FinishedRow>)}
              </ul>
            </section>
          )}
          {listLoaded && listCompetition.length === 0 && (
            <p className="rounded-xl border bg-card px-4 py-10 text-center text-muted-foreground">Todavía no hay competencias programadas.</p>
          )}
        </>
      )}

      {/* Modals */}
      <LoginModal open={loginModalOpen} onOpenChange={setLoginModalOpen} initialTab={loginTab} />
      <CreateTeamModal open={createTeamModalOpen} onOpenChange={setCreateTeamModalOpen} />
      <JoinTeamModal open={joinTeamModalOpen} onOpenChange={setJoinTeamModalOpen} />
      <CompetitionDetailsModal
        open={competitionDetailsOpen}
        onOpenChange={setCompetitionDetailsOpen}
        competition={competitionOpen}
        isJoined={!isAdmin && !!competitionOpen && joined(competitionOpen)}
        onJoin={!competitionOpen || !canEnroll(competitionOpen) ? undefined : () => {
          if (competitionOpen) {
            setCompetitionDetailsOpen(false)
            handleJoin(competitionOpen)
          }
        }}
      />
    </div>
  )
}
