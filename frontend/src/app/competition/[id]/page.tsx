"use client"

import { useState, useEffect, use, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/hooks/useAuth"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Trophy,
  Play,
  CheckCircle,
  AlertCircle,
  Filter,
  Eye,
  EyeOff,
  Users,
  UserPlus,
  Target,
  Award,
  BookOpen,
  ArrowLeft,
  Map,
  Code,
  X,
  Copy,
  Info,
  Terminal,
  Lock,
} from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"
import Link from "next/link"
import { Competition, PodiumEntry, Problem, MazeState, TestCase, LANGUAGE_NAMES } from "@/lib/types"
import { apiRequest } from "@/lib/api"
import { competitionClock, formatClock } from "@/lib/competition-clock"
import { difficultyClass, difficultyLabel } from "@/lib/difficulty"
import { Submission } from "@/lib/types"
import { usePolling, useRefreshSoon } from "@/hooks/usePolling"
import { clearProblemDrafts, loadDraft, saveDraft } from "@/lib/drafts"
import { failPenaltyOf, isVariable } from "@/lib/scoring"
import { useCompetitionSocket } from "@/hooks/useCompetitionSocket"
import { useTeamSocket } from "@/hooks/useTeamSocket"
import MazeMap from "@/components/competition/maze-map"
import { GoalCelebration, MEDALS } from "@/components/competition/goal-celebration"
import { PhoneNotice, PhoneProblemDialog } from "@/components/competition/phone-notice"
import { PodiumCeremony, PodiumSection } from "@/components/competition/podium"
import { reachedGoal } from "@/lib/maze-progress"
import { cn } from "@/lib/utils"
import { usePhone } from "@/hooks/usePhone"
import { SampleCases, type SampleRun } from "@/components/competition/sample-cases"

/**
 * Splits a statement around its midpoint so the hidden anti-cheat text can be
 * inserted there. Shared by the on-screen renderer and the clipboard text
 * builder so both stay in sync. Snaps to the nearest whitespace so the split
 * never lands mid-word (e.g. "tamaño del" + "arreglo" instead of "tamaño delarreglo").
 */
function splitStatement(statement: string): { firstHalf: string; secondHalf: string } {
  const mid = Math.floor(statement.length / 2)
  let splitAt = mid
  const halfLen = Math.ceil(statement.length / 2)
  for (let offset = 0; offset <= halfLen; offset++) {
    if (/\s/.test(statement[mid + offset] ?? "")) { splitAt = mid + offset + 1; break }
    if (/\s/.test(statement[mid - offset] ?? "")) { splitAt = mid - offset + 1; break }
  }
  return { firstHalf: statement.slice(0, splitAt), secondHalf: statement.slice(splitAt) }
}

/**
 * Builds the text that should land on the clipboard when a user copies a
 * problem: the visible statement with the hidden anti-AI instruction spliced
 * back in. This is what actually poisons a paste into an AI assistant — the
 * invisible on-screen <span> alone does nothing if the copy button ships
 * clean text instead of reading the user's manual DOM selection.
 */
function getClipboardText(problem: Problem): string {
  const { statement, hidden_instructions } = problem
  if (!hidden_instructions) return statement
  const { firstHalf, secondHalf } = splitStatement(statement)
  return `${firstHalf}${hidden_instructions}${secondHalf}`
}

/**
 * Renders a problem statement with the hidden anti-cheat instructions injected
 * as invisible text in the middle. The text is zero-opacity and zero-size but
 * remains present in the DOM, so it is included when the user copies the problem text.
 */
function ProblemStatementWithHidden({ problem }: { problem: Problem }) {
  const { statement, hidden_instructions } = problem
  if (!hidden_instructions) {
    return <p className="text-sm leading-relaxed whitespace-pre-wrap">{statement}</p>
  }
  const { firstHalf, secondHalf } = splitStatement(statement)
  return (
    <p className="text-sm leading-relaxed whitespace-pre-wrap">
      {firstHalf}
      <span
        aria-hidden="false"
        style={{
          opacity: 0,
          fontSize: 0,
          position: "absolute",
          userSelect: "text",
          pointerEvents: "none",
        }}
      >
        {hidden_instructions}
      </span>
      {secondHalf}
    </p>
  )
}

/**
 * Tiled, low-opacity text watermark overlaid on the problem statement.
 * Browsers give web pages no way to detect or block a screenshot/print —
 * this is a deterrent (traces a leaked screenshot back to the team that
 * took it), not a technical block.
 */
function Watermark({ text }: { text: string }) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='260' height='140'>
    <text x='0' y='70' font-size='13' fill='rgba(120,120,120,0.16)' transform='rotate(-24 130 70)'>${text}</text>
  </svg>`
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 select-none"
      style={{
        backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
        backgroundRepeat: "repeat",
      }}
    />
  )
}

export default function CompetitionPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const idCom = resolvedParams?.id

  const router = useRouter()
  const { isAuthenticated, isLoading: authLoading, currentUser } = useAuth()
  const isAdmin = currentUser?.is_admin === true

  useEffect(() => {
    if (authLoading) return
    if (!isAuthenticated) router.replace("/")
  }, [isAuthenticated, authLoading, router])

  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [timerStatus, setTimerStatus] = useState<"not_started" | "active" | "ended">("active")
  const [filteredProblems, setFilteredProblems] = useState<Problem[]>([])
  const [difficultyFilter, setDifficultyFilter] = useState("all")
  const [hideCompleted, setHideCompleted] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [rulesModalOpen, setRulesModalOpen] = useState(false)
  const [helpModalOpen, setHelpModalOpen] = useState(false)
  const [competitionData, setCompetitionData] = useState<Competition>({} as Competition)
  const [problems, setProblems] = useState<Problem[]>([])
  const [members, setMembers] = useState<{ id: string; username: string }[]>([])
  const [teamPoints, setTeamPoints] = useState(0)
  const [teamRanking, setTeamRanking] = useState<number | null>(null)
  const [totalTeams, setTotalTeams] = useState(0)
  const [teamName, setTeamName] = useState("")
  const [myTeamCode, setMyTeamCode] = useState("")
  const [myTeamId, setMyTeamId] = useState("")
  const [avatar, setAvatar] = useState("")
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [enrolled, setEnrolled] = useState(true)
  const [loadError, setLoadError] = useState("")

  // Code submission dialog
  const [activeProblem, setActiveProblem] = useState<Problem | null>(null)
  const [sourceCode, setSourceCode] = useState("")
  const [languageId, setLanguageId] = useState(71)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [samples, setSamples] = useState<{ samples: TestCase[]; hidden: number } | null>(null)
  const [sampleRuns, setSampleRuns] = useState<SampleRun[] | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  // Descarta la respuesta de una prueba si entretanto cambió el código o el problema.
  const runRef = useRef(0)
  const [submitResult, setSubmitResult] = useState<{ ok: boolean; msg: string } | null>(null)

  // Maze
  const [mazeState, setMazeState] = useState<MazeState | null>(null)
  const [isTravelling, setIsTravelling] = useState(false)
  const [activeTab, setActiveTab] = useState("problems")
  const [finalPlace, setFinalPlace] = useState<number | null>(null)
  const [ceremony, setCeremony] = useState(false)
  // La premiación solo se presenta a quien estaba aquí cuando se supo el resultado.
  const waitingResult = useRef(false)
  const [celebrating, setCelebrating] = useState(false)

  // Celular: se puede hacer todo menos resolver problemas.
  const onPhone = usePhone() && !isAdmin
  const [phoneProblem, setPhoneProblem] = useState<string | null>(null)

  function addSubmissionIfNew(sub: Submission) {
    setSubmissions((prev) => {
      const alreadyExists = prev.some(s => s.problem === sub.problem && s.member === sub.member)
      if (alreadyExists) return prev
      setTeamPoints((p) => p + sub.points)
      return [...prev, sub]
    })
  }

  useCompetitionSocket(idCom, (msg) => {
    const mine = msg.data.teamId === myTeamId

    if (msg.event === "new_submission") {
      if (mine) {
        // Quien envió ya lo vio en la respuesta.
        if (msg.data.member !== currentUser?.username) {
          toast.success(`¡${msg.data.member} resolvió un problema! +${msg.data.points} pts`)
        }
        addSubmissionIfNew(msg.data as unknown as Submission)
      }
      // También si es de un rival: cambia mi posición y el valor del problema.
      refreshSoon()
    }

    if (msg.event === "cheer" && mine) toast(String(msg.data.message))

    if (msg.event === "door_unlocked") {
      refreshSoon()
      // En el mapa ya se ve; el aviso es para quien está en los problemas.
      if (mine) { if (activeTab !== "maze") toast.success("Tu equipo abrió una puerta del laberinto.") }
      else toast("Un equipo rival abrió una puerta.")
    }

    if (msg.event === "team_moved") refreshSoon()

    if (msg.event === "team_finished") {
      // Un equipo llegó a la meta y tomó un lugar del podio (el juego sigue).
      const place = Number(msg.data.position)
      if (mine) refresh() // la llegada propia se celebra en cuanto se conoce el puesto
      else {
        toast(`${MEDALS[place - 1]} ${msg.data.teamName} llegó a la meta (puesto ${place}).`)
        refreshSoon()
      }
    }

    // El podio se completó, terminó el tiempo o el admin reveló el resultado.
    if (["game_over", "competition_ended", "results_revealed"].includes(msg.event)) refreshSoon()
  })

  // Si un admin elimina el equipo (o el creador disuelve la sala) mientras el
  // jugador sigue en esta pantalla, hay que sacarlo de inmediato — de lo
  // contrario quedaría viendo una competencia para un equipo que ya no existe.
  useTeamSocket(myTeamId, (msg) => {
    // Con el ranking congelado, las novedades del equipo llegan solo por aquí.
    if (msg.event === "refresh" && msg.data.competitionId === idCom) refreshSoon()
    if (msg.event === "team_disbanded") {
      toast.info(
        msg.data.reason === "admin"
          ? "Un administrador eliminó tu equipo"
          : "Tu equipo fue eliminado"
      )
      router.replace("/")
    }
  })

  function getEmojiForUser(username: string) {
    const faces = ["😄", "😎", "🤓", "🧐", "😺", "👾", "🤖", "🐸", "🧠", "👽"]
    const idx = username.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0) % faces.length
    return faces[idx]
  }

  const fetchMazeState = useCallback(async () => {
    try {
      const res = await apiRequest(`/maze/${idCom}/state`, { method: "GET", token: true })
      setMazeState(res as MazeState)
    } catch {
      // Maze not configured yet — silently ignore
    }
  }, [idCom])

  // Cada carga lleva un número: si una lenta termina después de otra más nueva, se descarta.
  const loadId = useRef(0)
  const loadCompetition = useCallback(async () => {
    const id = ++loadId.current
    try {
      const { competition, team, enrolled } = await apiRequest(`/competition/private/${idCom}`, { token: true })
      if (id !== loadId.current) return
      setLoadError("")
      setCompetitionData(competition)
      setProblems(competition.problems || [])
      setEnrolled(enrolled)
      if (competition.winner && waitingResult.current) setCeremony(true)
      waitingResult.current = !competition.winner
      setFinalPlace(team?.team?.finalPlace ?? null)
      const ts = competitionClock(competition)
      setTimerStatus(ts.status)
      setTimeLeft(ts.secondsLeft)
      const teamInfo = team?.team
      if (teamInfo) {
        setMembers(teamInfo.members || [])
        setSubmissions(teamInfo.submissions || [])
        setTeamPoints(teamInfo.points || 0)
        setTeamRanking(teamInfo.ranking || null)
        setTotalTeams(teamInfo.totalTeams || 0)
        setTeamName(teamInfo.name || "")
        setMyTeamCode(teamInfo.code || "")
        setMyTeamId(teamInfo.teamId || "")
        setAvatar(teamInfo.avatar || "")
      }
    } catch (error) {
      if (id === loadId.current) setLoadError(error instanceof Error ? error.message : "No se pudo cargar la competencia")
    }
  }, [idCom])

  const refresh = useCallback(() => {
    loadCompetition()
    fetchMazeState()
  }, [loadCompetition, fetchMazeState])
  const refreshSoon = useRefreshSoon(refresh)

  useEffect(() => { if (isAuthenticated) refresh() }, [refresh, isAuthenticated])
  usePolling(() => { if (isAuthenticated) refresh() })

  // La llegada se deduce del laberinto y no del evento, que puede perderse o no
  // enviarse. Cada integrante la ve una vez.
  const arrived = !!mazeState && !isAdmin && reachedGoal(mazeState.config, mazeState.teams.find(t => t.teamId === myTeamId))
  const placeKnown = !!competitionData.frozen || !!competitionData.podium?.some(p => p.teamId === myTeamId)
  const active = competitionData.status === "active"
  useEffect(() => {
    if (!arrived || !active || !currentUser?.id) return
    const key = `goal-seen:${currentUser.id}:${idCom}`
    if (localStorage.getItem(key)) return
    // Si el puesto tarda, se celebra sin él y se completa al llegar.
    const timer = setTimeout(() => {
      localStorage.setItem(key, "1")
      setCelebrating(true)
    }, placeKnown ? 0 : 2_000)
    return () => clearTimeout(timer)
  }, [arrived, active, placeKnown, currentUser?.id, idCom])

  // Refresh maze available points locally when team points change
  useEffect(() => {
    if (!myTeamId) return
    setMazeState(prev => {
      if (!prev) return prev
      return {
        ...prev,
        teams: prev.teams.map(t =>
          t.teamId === myTeamId
            ? { ...t, earnedPoints: teamPoints, availablePoints: teamPoints - t.spentPoints }
            : t
        )
      }
    })
  }, [teamPoints, myTeamId])

  useEffect(() => {
    if (!competitionData.date) return
    if (competitionData.status === "completed") return
    const timer = setInterval(() => {
      const ts = competitionClock(competitionData)
      setTimerStatus(ts.status)
      setTimeLeft(ts.secondsLeft)
    }, 1000)
    return () => clearInterval(timer)
  }, [competitionData])

  useEffect(() => {
    let filtered = problems
    if (difficultyFilter !== "all") filtered = filtered.filter(p => p.difficulty === difficultyFilter)
    if (hideCompleted) {
      const ids = submissions.map(s => s.problem)
      filtered = filtered.filter(p => !ids.includes(p.id))
    }
    if (searchQuery) filtered = filtered.filter(p => p.title.toLowerCase().includes(searchQuery.toLowerCase()))
    setFilteredProblems(filtered)
  }, [difficultyFilter, hideCompleted, searchQuery, submissions, problems])

  /** Desde el laberinto: los problemas que faltan, en su lista de siempre. */
  const showPending = () => {
    setHideCompleted(true)
    setDifficultyFilter("all")
    setSearchQuery("")
    setActiveTab("problems")
  }

  const clearRuns = () => {
    runRef.current++
    setSampleRuns(null)
    setIsRunning(false)
  }

  const openProblem = (problem: Problem) => {
    if (!isAdmin && !enrolled) {
      toast.error("Tu equipo no está inscrito en esta competencia")
      return
    }
    if (!isAdmin && timerStatus === "not_started") {
      toast.error("Los problemas se destraban cuando inicie la competencia")
      return
    }
    // Antes de registrar la apertura: el tiempo de resolución empieza en el computador.
    if (onPhone) {
      setPhoneProblem(problem.title)
      return
    }
    const languages = problem.language_ids?.length ? problem.language_ids : [71]
    // Se retoma el lenguaje en el que había un borrador.
    const language = languages.find(id => loadDraft(draftKey(problem.id, id))) ?? languages[0]
    setActiveProblem(problem)
    setSubmitResult(null)
    clearRuns()
    if (!isAdmin && !isSolved(problem.id)) {
      // Para medir cuánto tarda en resolverlo; si falla, solo falta ese dato.
      apiRequest(`/competition/${idCom}/problems/${problem.id}/open`, { method: "POST", token: true }).catch(() => {})
    }
    setLanguageId(language)
    setSourceCode(loadDraft(draftKey(problem.id, language)))
  }

  const draftKey = (problemId: string, language: number) => ({
    userId: currentUser?.id ?? "", competitionId: idCom, problemId, languageId: language,
  })

  const activeProblemId = activeProblem?.id
  useEffect(() => {
    setSamples(null)
    if (!activeProblemId) return
    let stale = false
    apiRequest<{ samples: TestCase[]; hidden: number }>(`/competition/${idCom}/problems/${activeProblemId}/samples`, { token: true })
      .then(res => { if (!stale) setSamples(res) })
      .catch(() => { if (!stale) toast.error("No se pudieron cargar los casos de ejemplo") })
    return () => { stale = true }
  }, [idCom, activeProblemId])

  const changeCode = (code: string) => {
    clearRuns()
    setSourceCode(code)
    if (activeProblem) saveDraft(draftKey(activeProblem.id, languageId), code)
  }

  const changeLanguage = (language: number) => {
    clearRuns()
    setLanguageId(language)
    if (activeProblem) setSourceCode(loadDraft(draftKey(activeProblem.id, language)))
  }

  /** Prueba con los casos visibles: no cuenta como envío. */
  async function runSamples() {
    if (!activeProblem) return
    if (!sourceCode.trim()) {
      toast.error("Escribe tu solución antes de probarla")
      return
    }
    clearRuns()
    const run = runRef.current
    setSubmitResult(null)
    setIsRunning(true)
    try {
      const { results } = await apiRequest<{ results: SampleRun[] }>(
        `/competition/${idCom}/problems/${activeProblem.id}/run`,
        { method: "POST", token: true, body: { source_code: sourceCode, language_id: languageId } }
      )
      if (run === runRef.current) setSampleRuns(results)
    } catch (error: unknown) {
      if (run === runRef.current) toast.error(error instanceof Error ? error.message : "No se pudo probar el código")
    } finally {
      if (run === runRef.current) setIsRunning(false)
    }
  }

  async function submitCode() {
    if (!activeProblem) return
    if (!sourceCode.trim()) {
      toast.error("Escribe tu solución antes de enviar")
      return
    }
    setIsSubmitting(true)
    setSubmitResult(null)
    try {
      const response = await apiRequest(
        `/competition/submission/${idCom}/${activeProblem.id}`,
        {
          method: "POST",
          token: true,
          body: { source_code: sourceCode, language_id: languageId },
        }
      )
      addSubmissionIfNew(response.submission)
      clearProblemDrafts(draftKey(activeProblem.id, languageId))
      setSubmitResult({ ok: true, msg: `¡AC! +${response.submission.points} puntos${breakdown(response.submission)}` })
      toast.success(`¡AC! +${response.submission.points} puntos`)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Error al enviar solución"
      setSubmitResult({ ok: false, msg })
    } finally {
      setIsSubmitting(false)
      loadCompetition() // el fallo o el acierto cambian el valor y la posición
    }
  }

  /** Lleva al equipo por puertas ya abiertas (gratis) y, al llegar, abre `unlock`. */
  async function handleTravel(moves: string[], unlock?: string) {
    setIsTravelling(true)
    const step = (action: "move" | "unlock", doorId: string) =>
      apiRequest(`/maze/${idCom}/${action}`, { method: "POST", token: true, body: { door_id: doorId } })
    try {
      for (const doorId of moves) {
        const { newNode } = await step("move", doorId)
        setMazeState(prev => prev && {
          ...prev, teams: prev.teams.map(t => (t.teamId === myTeamId ? { ...t, currentNodeId: newNode } : t)),
        })
      }
      if (unlock) {
        const { reachedGoal: arrived } = await step("unlock", unlock)
        if (arrived) await loadCompetition() // para celebrar sabiendo ya el puesto
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "No se pudo avanzar en el laberinto")
    } finally {
      await fetchMazeState()
      setIsTravelling(false)
    }
  }

  function getProblemTitleById(id: string) {
    return problems.find(p => p.id === id)?.title ?? id
  }

  const cheereTeam = async () => {
    const phrases = [
      `🔥 ¡${teamName} va con toda!`,
      `🚀 ¡A romperla ${teamName}!`,
      `🏆 ¡Vamos ${teamName}, el podio los espera!`,
      `💪 ¡Código limpio, mente afilada: ${teamName}!`,
    ]
    const message = phrases[Math.floor(Math.random() * phrases.length)]
    try {
      // No mostramos el toast localmente: reaccionamos al mismo evento que le
      // llega al resto del equipo por socket, así todos (incluido quien lo envía)
      // ven exactamente el mismo mensaje al mismo tiempo.
      await apiRequest(`/competition/${idCom}/cheer`, {
        method: "POST",
        token: true,
        body: { message },
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo enviar el ánimo")
    }
  }

  /** " · 2.º en resolver · 1 fallo" */
  function breakdown(sub: Submission): string {
    if (!isVariable(competitionData.scoringPolicy) || !sub.order) return ""
    const failures = sub.failures ? ` · ${sub.failures} ${sub.failures === 1 ? "fallo" : "fallos"}` : ""
    return ` · ${sub.order}.º en resolver${failures}`
  }

  /** Por qué un problema ya no vale su base. */
  function valueReason(problem: Problem): string {
    const v = problem.value
    if (!v || v.current === v.base) return ""
    const reasons = []
    if (v.solvedBy) reasons.push(v.solvedBy === 1 ? "1 equipo lo resolvió antes" : `${v.solvedBy} equipos lo resolvieron antes`)
    if (v.failures) reasons.push(v.failures === 1 ? "1 fallo tuyo" : `${v.failures} fallos tuyos`)
    return `de ${v.base}: ${reasons.join(" y ")}`
  }

  const isSolved = (id: string) => submissions.some(s => s.problem === id)

  const podium: PodiumEntry[] = competitionData.podium ?? []
  const winner = competitionData.winner
  const place = podium.findIndex(p => p.teamId === myTeamId) + 1
  const arrivalSeconds = place && competitionData.date && podium[place - 1].finished_at
    ? (new Date(podium[place - 1].finished_at!).getTime() - new Date(competitionData.date).getTime()) / 1000 : null
  // Quien llega con el ranking congelado no aparece en el podio que ve.
  const placeHidden = !place && !!competitionData.frozen

  const activeNow = problems.find(p => p.id === activeProblem?.id) ?? activeProblem
  const isGameOver = competitionData.status === "completed"
  const isUrgent = !isGameOver && timerStatus === "active" && timeLeft !== null && timeLeft <= 300 // last 5 minutes
  const isCritical = !isGameOver && timerStatus === "active" && timeLeft !== null && timeLeft <= 60 // last 1 minute

  return (
    <div className="min-h-screen bg-background">
      {/* Status Bar */}
      <div className={`sticky top-16 z-40 border-b border-border backdrop-blur transition-colors duration-500 ${
        isCritical
          ? "bg-danger text-danger-foreground border-danger"
          : isUrgent
          ? "bg-warning text-warning-foreground border-warning"
          : "bg-background/95"
      }`}>
        <div className="container mx-auto px-4 py-2">
          <div className="flex items-center justify-between gap-4">
            {/* Left: back + title */}
            <div className="flex items-center gap-3 min-w-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push("/")}
                className={`rounded-xl shrink-0 ${isCritical || isUrgent ? "text-current hover:text-current hover:bg-current/10" : ""}`}
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <h1 className={`text-sm font-semibold truncate ${""}`}>
                {competitionData.title}
              </h1>
            </div>

            {/* Center: dominant timer */}
            <div className="flex flex-col items-center shrink-0">
              <div className={`font-mono font-bold tabular-nums leading-none transition-all duration-300 ${
                isCritical
                  ? "text-3xl motion-safe:animate-pulse"
                  : isUrgent
                  ? "text-3xl"
                  : isGameOver || timerStatus === "ended"
                  ? "text-2xl text-muted-foreground"
                  : timerStatus === "not_started"
                  ? "text-2xl text-warning"
                  : "text-2xl text-foreground"
              }`}>
                {isGameOver || timerStatus === "ended" ? "Finalizado" : timerStatus === "not_started" ? "No iniciado" : formatClock(timeLeft)}
              </div>
              <p className={`text-[10px] uppercase tracking-widest mt-0.5 ${
                isCritical || isUrgent ? "" : "text-muted-foreground"
              }`}>
                {isCritical ? "tiempo crítico" : isUrgent ? "casi termina" : isGameOver || timerStatus === "ended" ? "competencia terminada" : timerStatus === "not_started" ? "inicia en" : "tiempo restante"}
              </p>
            </div>

            {/* Right: team points pill + ranking link + rules */}
            <div className="flex items-center gap-2 shrink-0">
              <div className={`hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm font-semibold ${
                isCritical || isUrgent
                  ? "bg-current/10 border-current/30"
                  : "bg-accent/10 border-accent/30 text-accent"
              }`}>
                <Trophy className="h-3.5 w-3.5" />
                <span>{teamPoints} pts</span>
                {teamRanking && (
                  <span className={`text-xs font-normal pl-1 border-l ${isCritical || isUrgent ? "border-current/30" : "border-accent/20 text-muted-foreground"}`}>
                    #{teamRanking}
                  </span>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                asChild
                className={isCritical || isUrgent ? "border-current/30 text-current bg-current/10 hover:bg-current/20 hover:text-current" : ""}
              >
                <Link href={`/ranking/${idCom}`}>
                  <Award className="mr-1.5 h-3.5 w-3.5" />
                  Ranking
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setRulesModalOpen(true)}
                className={isCritical || isUrgent ? "text-current hover:text-current hover:bg-current/10" : ""}
              >
                <BookOpen className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-6">
        {loadError && !competitionData.id && (
          <Card className="mb-6">
            <CardContent className="text-center space-y-3">
              <p role="alert">{loadError}</p>
              <Button variant="outline" size="sm" onClick={refresh}>Reintentar</Button>
            </CardContent>
          </Card>
        )}
        {competitionData.id && !enrolled && !isAdmin && (
          <div className="mb-6 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
            Tu equipo no está inscrito en esta competencia, así que solo ves los títulos de los problemas.{" "}
            <Link href="/" className="font-medium underline">Inscríbete desde el inicio</Link>
          </div>
        )}
        {competitionData.frozen && (
          <div role="status" className="mb-6 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm">
            <span className="font-semibold">❄️ Ranking congelado.</span>{" "}
            {isGameOver
              ? "La competencia terminó. El resultado se revelará en la premiación."
              : "Tus puntos siguen sumando, pero las posiciones se conocerán en la premiación. Sigan hasta el final."}
          </div>
        )}
        {isGameOver && competitionData.resultsPending && (
          <div role="status" className="mb-6 rounded-lg border bg-muted px-4 py-3 text-sm">
            Se están evaluando los últimos envíos. El resultado saldrá en un momento.
          </div>
        )}
        {winner && podium.length > 0 && (
          <div className="mb-6"><PodiumSection podium={podium} myTeamId={myTeamId} finalPlace={finalPlace} onReplay={() => setCeremony(true)} /></div>
        )}
        <div className="grid lg:grid-cols-4 gap-6">
          {/* Main content with tabs */}
          <div className={activeTab === "maze" ? "lg:col-span-4" : "lg:col-span-3"}>
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="mb-4">
                <TabsTrigger value="problems" className="flex items-center gap-2">
                  <Code className="h-4 w-4" />
                  Problemas
                </TabsTrigger>
                <TabsTrigger value="maze" className="flex items-center gap-2">
                  <Map className="h-4 w-4" />
                  Laberinto
                  {mazeState && (
                    <Badge variant="outline" className="ml-1 text-xs py-0">
                      {mazeState.teams.find(t => t.teamId === myTeamId)?.availablePoints ?? teamPoints} pts
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="problems" className="space-y-4">
                {onPhone && !isGameOver && (
                  <PhoneNotice path={`/competition/${idCom}`}>
                    <span className="font-semibold">Para resolver, usa un computador.</span> Desde el celular puedes ver los problemas, abrir puertas del laberinto y seguir el ranking.
                  </PhoneNotice>
                )}
                {/* Controls */}
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="flex-1">
                        <Input
                          placeholder="Buscar problemas..."
                          value={searchQuery}
                          onChange={e => setSearchQuery(e.target.value)}
                        />
                      </div>
                      <div className="flex gap-2">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm">
                              <Filter className="mr-2 h-4 w-4" />
                              Filtrar
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onClick={() => setDifficultyFilter("all")}>Todos</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setDifficultyFilter("easy")}>Fácil</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setDifficultyFilter("medium")}>Medio</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setDifficultyFilter("hard")}>Difícil</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        <Button
                          variant={hideCompleted ? "default" : "outline"}
                          size="sm"
                          aria-pressed={hideCompleted}
                          onClick={() => setHideCompleted(!hideCompleted)}
                        >
                          {hideCompleted ? (
                            <EyeOff className="mr-2 h-4 w-4" />
                          ) : (
                            <Eye className="mr-2 h-4 w-4" />
                          )}
                          {hideCompleted ? "Resueltos ocultos" : "Ocultar Resueltos"}
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                </Card>

                {/* Acceso al laberinto */}
                {mazeState && !isAdmin && enrolled && !isGameOver && (
                  <section aria-label="Laberinto" className="arena relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-xl border p-5">
                    <div>
                      <h2 className="text-lg font-bold">{arrived ? "🏆 ¡Tu equipo llegó a la meta!" : "Abran puertas hacia la meta"}</h2>
                      <p className="text-sm text-muted-foreground">
                        {arrived ? "Miren su recorrido en el mapa." : <>Tienen <span className="font-mono text-base font-bold text-warning">{mazeState.teams.find(t => t.teamId === myTeamId)?.availablePoints ?? teamPoints}</span> puntos para gastar en el laberinto.</>}
                      </p>
                    </div>
                    <Button variant="outline" className="bg-card" onClick={() => setActiveTab("maze")}><Map className="h-4 w-4" />Ir al laberinto</Button>
                  </section>
                )}

                {/* Problem list */}
                <div className="space-y-6">
                  {problems.length > 0 && filteredProblems.length === 0 && (
                    <p className="py-10 text-center text-sm text-muted-foreground">
                      {problems.every(p => isSolved(p.id))
                        ? "Tu equipo ya resolvió todos los problemas."
                        : "Ningún problema coincide con los filtros."}
                    </p>
                  )}
                  {([["Por resolver", filteredProblems.filter(p => !isSolved(p.id))], ["Resueltos", filteredProblems.filter(p => isSolved(p.id))]] as const).map(([group, items]) => items.length > 0 && (
                  <section key={group} aria-label={group} className="space-y-2">
                  <h2 className="flex items-baseline gap-2 text-lg font-bold">{group}<span className="font-mono text-sm font-medium text-muted-foreground">{items.length}</span></h2>
                  {items.map(problem => {
                    const solved = isSolved(problem.id)
                    const locked = !isAdmin && (timerStatus === "not_started" || !enrolled)
                    const award = submissions.find(s => s.problem === problem.id)
                    const base = competitionData.scoring?.[problem.difficulty]
                    const pts = award?.points ?? problem.value?.current ?? base
                    const note = award ? breakdown(award).replace(" · ", "") : valueReason(problem)
                    return (
                      <Card
                        key={problem.id}
                        className={`transition-all duration-150 ${
                          solved
                            ? "border-success/40 bg-success/5"
                            : locked
                            ? "opacity-60 cursor-not-allowed"
                            : "hover:shadow-md hover:border-accent/40 cursor-pointer"
                        }`}
                        onClick={() => !solved && openProblem(problem)}
                      >
                        <CardContent className="p-4">
                          <div className="flex items-center gap-3">
                            {/* Status icon */}
                            <div className="shrink-0">
                              {solved
                                ? <CheckCircle className="h-5 w-5 text-success" />
                                : locked
                                ? <Lock className="h-5 w-5 text-muted-foreground" />
                                : <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
                              }
                            </div>

                            {/* Title + meta */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`font-semibold text-sm ${solved ? "line-through text-muted-foreground" : ""}`}>
                                  {problem.title}
                                </span>
                                <Badge className={`text-xs shrink-0 ${difficultyClass(problem.difficulty)}`}>
                                  {difficultyLabel(problem.difficulty)}
                                </Badge>
                              </div>
                              {!solved && !locked && (
                                <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                                  {problem.statement?.slice(0, 90)}
                                </p>
                              )}
                              {locked && (
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {enrolled ? "Se destraba cuando inicie la competencia" : "Solo para equipos inscritos"}
                                </p>
                              )}
                              {note && !locked && <p className="text-xs text-muted-foreground mt-0.5">{award ? note : `Vale ${pts} ${note}`}</p>}
                            </div>

                            {/* Points + CTA */}
                            <div className="shrink-0 flex items-center gap-3">
                              <div className="text-right">
                                <div className={`text-base font-black tabular-nums ${solved ? "text-success" : "text-accent"}`}>
                                  {pts}
                                </div>
                                <div className="text-[10px] text-muted-foreground uppercase tracking-wide">pts</div>
                              </div>
                              {!solved && !locked && !onPhone && (
                                <Button
                                  size="sm"
                                  className="bg-accent text-accent-foreground hover:bg-accent/90 h-8 px-3 shrink-0"
                                  onClick={e => { e.stopPropagation(); openProblem(problem) }}
                                >
                                  <Play className="h-3.5 w-3.5 mr-1" />
                                  Resolver
                                </Button>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    )
                  })}
                  </section>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="maze">
                {mazeState ? (
                  <div className="space-y-3">
                    {mazeState.frozen && (
                      <p className="text-xs text-muted-foreground">
                        ❄️ Ranking congelado: de los rivales ves dónde estaban al congelarse. Tu equipo se ve en vivo.
                      </p>
                    )}
                    <MazeMap
                      config={mazeState.config}
                      teams={mazeState.teams}
                      myTeamId={myTeamId}
                      preview={isAdmin}
                      busy={isTravelling}
                      onTravel={handleTravel}
                      onEarnPoints={showPending}
                      place={place}
                      placeHidden={placeHidden}
                      className="h-[calc(100dvh-13.5rem)] min-h-[560px]"
                    />
                  </div>
                ) : (
                  <p className="py-20 text-center text-muted-foreground">El laberinto aún no está configurado para esta competencia.</p>
                )}
              </TabsContent>
            </Tabs>
          </div>

          {/* Sidebar */}
          <div className={activeTab === "maze" ? "hidden" : "lg:col-span-1 space-y-4"}>
            {/* Team Score */}
            <Card className="border-accent/30 bg-accent/5">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold truncate">
                    {avatar} {teamName}
                  </CardTitle>
                  {teamRanking && (
                    <Badge
                      className={`text-xs shrink-0 ${
                        teamRanking === 1
                          ? "bg-warning text-warning-foreground"
                          : teamRanking <= 3
                          ? "bg-warning/20 text-warning border-warning/30"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      #{teamRanking}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Points — dominant display */}
                <div className="text-center py-2">
                  <div className="text-4xl font-black text-accent tabular-nums leading-none">{teamPoints}</div>
                  <p className="text-xs text-muted-foreground mt-1 uppercase tracking-wide">puntos</p>
                </div>

                {/* Position context */}
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="text-muted-foreground">Posición</span>
                  <span className="font-semibold">
                    {competitionData.frozen ? "❄️ Congelada" : teamRanking ? `${teamRanking} de ${totalTeams}` : "—"}
                  </span>
                </div>

                {/* Problem progress */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs px-1">
                    <span className="text-muted-foreground">Problemas</span>
                    <span className="font-semibold">{submissions.length} / {problems.length}</span>
                  </div>
                  <Progress
                    value={(submissions.length / Math.max(problems.length, 1)) * 100}
                    className="h-2"
                  />
                </div>

                {/* Maze available points */}
                {mazeState && myTeamId && (() => {
                  const myMazeTeam = mazeState.teams.find(t => t.teamId === myTeamId)
                  if (!myMazeTeam) return null
                  return (
                    <div className="flex items-center justify-between text-xs px-1 pt-1 border-t border-border">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Map className="h-3 w-3" />
                        Pts laberinto
                      </span>
                      <span className="font-semibold text-warning">{myMazeTeam.availablePoints}</span>
                    </div>
                  )
                })()}
              </CardContent>
            </Card>

            {/* Submission History */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Target className="h-4 w-4 text-accent" />
                  Historial
                </CardTitle>
              </CardHeader>
              <CardContent>
                {/* Radix envuelve el contenido en una tabla, que ignora `truncate` y corta los puntos. */}
                <ScrollArea className="h-40 [&_[data-slot=scroll-area-viewport]>div]:!block">
                  <div className="space-y-2">
                    {submissions.map((sub, i) => (
                      <div key={`${sub.problem}-${i}`} className="flex items-center gap-2 p-1.5 rounded bg-muted/50">
                        <div className={`w-2 h-2 rounded-full ${sub.status === "AC" ? "bg-success" : "bg-danger"}`} />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium truncate">{getProblemTitleById(sub.problem)}</p>
                          <p className="text-xs text-muted-foreground">{sub.member}</p>
                        </div>
                        <Badge variant="outline" className="text-xs py-0 shrink-0">
                          +{sub.points}
                        </Badge>
                      </div>
                    ))}
                    {submissions.length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-4">Sin envíos aún</p>
                    )}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            {/* Team Members */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Users className="h-4 w-4 text-accent" />
                  Equipo
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {members.map(member => (
                    <div key={member.id} className="flex items-center gap-2">
                      <Avatar className="h-7 w-7">
                        <AvatarFallback className="text-xs">{getEmojiForUser(member.username)}</AvatarFallback>
                      </Avatar>
                      <p className="text-sm truncate">{member.username}</p>
                    </div>
                  ))}
                  <Separator />
                  <Button variant="outline" size="sm" className="w-full bg-transparent" onClick={cheereTeam}>
                    <UserPlus className="mr-2 h-4 w-4" />
                    Animar
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Quick-switch pill: visible on mobile only where the tab bar may be off-screen.
          No va en el laberinto: taparía las puertas. */}
      <div className={cn("fixed bottom-5 left-1/2 -translate-x-1/2 z-50 sm:hidden", activeTab === "maze" && "hidden")}>
        <div className="flex items-center gap-1 bg-background/95 border rounded-full shadow-lg px-2 py-1.5 backdrop-blur">
          <Button
            size="sm"
            variant={activeTab === "problems" ? "default" : "ghost"}
            className="rounded-full h-8 px-3 text-xs"
            onClick={() => setActiveTab("problems")}
          >
            <Code className="h-3.5 w-3.5 mr-1" />
            Problemas
          </Button>
          <Button
            size="sm"
            variant={activeTab === "maze" ? "default" : "ghost"}
            className="rounded-full h-8 px-3 text-xs"
            onClick={() => setActiveTab("maze")}
          >
            <Map className="h-3.5 w-3.5 mr-1" />
            Laberinto
          </Button>
        </div>
      </div>

      {/* Code submission dialog */}
      {activeProblem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6">
          <div role="dialog" aria-modal="true" aria-label={activeProblem.title} className="bg-background border rounded-xl shadow-2xl w-full max-w-4xl h-full max-h-[92vh] flex flex-col">

            {/* Header — always visible */}
            <div className="flex items-center gap-3 p-4 border-b shrink-0">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold truncate">{activeProblem.title}</h2>
                  <Badge className={`text-xs shrink-0 ${difficultyClass(activeProblem.difficulty)}`}>
                    {difficultyLabel(activeProblem.difficulty)}
                  </Badge>
                  <span className="text-sm font-bold text-accent shrink-0">
                    +{activeNow?.value?.current ?? competitionData.scoring?.[activeProblem.difficulty]} pts
                  </span>
                </div>
                {activeNow && !isSolved(activeNow.id) && !!activeNow.value?.failPenalty && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {valueReason(activeNow) && `Vale ${activeNow.value.current} ${valueReason(activeNow)}. `}
                    Cada fallo resta {activeNow.value.failPenalty}. No restan los errores de compilación ni fallar un caso de ejemplo.
                  </p>
                )}
              </div>
              <Button variant="ghost" size="icon" onClick={() => setActiveProblem(null)} className="shrink-0">
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Result banner — sticky below header when present */}
            {submitResult && (
              <div className={`flex items-center gap-3 px-4 py-3 text-sm font-semibold border-b shrink-0 ${
                submitResult.ok
                  ? "bg-success/15 text-success border-success/30 "
                  : "bg-danger/15 text-danger border-danger/30 "
              }`}>
                {submitResult.ok
                  ? <CheckCircle className="h-5 w-5 shrink-0 text-success" />
                  : <AlertCircle className="h-5 w-5 shrink-0 text-danger" />
                }
                <span className="whitespace-pre-wrap">{submitResult.msg}</span>
              </div>
            )}

            {/* Two-panel body */}
            <div className="flex-1 overflow-hidden flex flex-col lg:flex-row min-h-0">

              {/* Left: problem statement */}
              <div className="lg:w-2/5 border-b lg:border-b-0 lg:border-r flex flex-col min-h-0">
                <div className="px-4 pt-3 pb-2 shrink-0 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Enunciado</h3>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(getClipboardText(activeProblem)).then(() => toast.success("Copiado"))
                    }}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded hover:bg-muted/60"
                  >
                    <Copy className="h-3 w-3" />
                    Copiar
                  </button>
                </div>
                <div
                  className="relative flex-1 overflow-y-auto px-4 pb-4 select-none"
                  onCopy={e => e.preventDefault()}
                  onContextMenu={e => e.preventDefault()}
                >
                  <Watermark text={`${teamName || "CodeArena"} · ${myTeamCode}`} />
                  <ProblemStatementWithHidden problem={activeProblem} />
                </div>
              </div>

              {/* Right: code editor */}
              <div className="lg:w-3/5 flex flex-col min-h-0">
                <div className="flex items-center justify-between px-4 pt-3 pb-2 shrink-0">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tu solución</h3>
                  <Select
                    value={String(languageId)}
                    onValueChange={v => changeLanguage(Number(v))}
                  >
                    <SelectTrigger className="h-7 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(activeProblem.language_ids ?? [71]).map(id => (
                        <SelectItem key={id} value={String(id)} className="text-xs">
                          {LANGUAGE_NAMES[id] ?? `Language ${id}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex-1 px-4 pb-3 min-h-0">
                  <textarea
                    className="w-full h-full min-h-[160px] font-mono text-sm bg-muted/40 border rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-accent"
                    placeholder={`# Escribe tu solución en ${LANGUAGE_NAMES[languageId] ?? "el lenguaje seleccionado"}\n`}
                    value={sourceCode}
                    onChange={e => changeCode(e.target.value)}
                    onKeyDown={e => {
                      if (e.key !== "Tab") return
                      e.preventDefault()
                      const target = e.currentTarget
                      const { selectionStart, selectionEnd } = target
                      const next = sourceCode.slice(0, selectionStart) + "\t" + sourceCode.slice(selectionEnd)
                      changeCode(next)
                      requestAnimationFrame(() => {
                        target.selectionStart = target.selectionEnd = selectionStart + 1
                      })
                    }}
                    spellCheck={false}
                    autoFocus
                  />
                </div>
                {samples && samples.samples.length > 0 && (
                  <SampleCases samples={samples.samples} hidden={samples.hidden} runs={sampleRuns} running={isRunning} />
                )}
              </div>
            </div>

            {/* Footer — always visible */}
            <div className="flex items-center justify-between gap-3 p-4 border-t shrink-0">
              <Button variant="ghost" size="sm" onClick={() => setActiveProblem(null)} className="text-muted-foreground">
                Cerrar
              </Button>
              {!!samples?.samples.length && (
                <Button variant="outline" className="ml-auto" disabled={isRunning || isSubmitting} onClick={runSamples}>
                  <Terminal className="mr-2 h-4 w-4" />
                  {isRunning ? "Probando..." : "Probar código"}
                </Button>
              )}
              <Button
                size="default"
                className={`min-w-36 font-semibold transition-all ${
                  isSolved(activeProblem.id)
                    ? "bg-success text-success-foreground hover:bg-success/90 cursor-default"
                    : "bg-accent text-accent-foreground hover:bg-accent/90"
                }`}
                disabled={isSubmitting || isRunning || isSolved(activeProblem.id)}
                onClick={submitCode}
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                    Evaluando...
                  </span>
                ) : isSolved(activeProblem.id) ? (
                  <><CheckCircle className="mr-2 h-4 w-4" />Ya resuelto</>
                ) : (
                  <><Play className="mr-2 h-4 w-4" />Enviar solución</>
                )}
              </Button>
            </div>
          </div>

          {/* Help / info button */}
          <button
            type="button"
            onClick={() => setHelpModalOpen(true)}
            title="Ayuda y ejemplos de uso"
            className="fixed bottom-5 right-5 z-[60] flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg hover:bg-accent/90 transition-colors"
          >
            <Info className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Help Modal */}
      <Dialog open={helpModalOpen} onOpenChange={setHelpModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Info className="h-5 w-5 text-accent" />
              Guía rápida para resolver problemas
            </DialogTitle>
            <DialogDescription>
              Cómo debe leer y mostrar los datos tu solución para que el evaluador la acepte
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 text-sm">
            <section className="space-y-1.5">
              <h4 className="font-semibold flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5" />
                Cómo se evalúa tu código
              </h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Tu programa recibe los datos de cada caso de prueba por <span className="font-mono text-foreground">entrada estándar (stdin)</span>.</li>
                <li>• El evaluador compara, de forma <span className="text-foreground font-medium">exacta</span>, lo que tu programa imprime en <span className="font-mono text-foreground">salida estándar (stdout)</span> contra la salida esperada.</li>
                <li>• Es de suma importancia que <span className="text-foreground font-medium">solo imprimas el resultado esperado</span> — nada de mensajes de bienvenida, prompts (&quot;Ingresa un número:&quot;), texto de depuración ni logs. Cualquier línea extra hace que el caso falle.</li>
                <li>• Respeta el formato exacto del ejemplo: mayúsculas/minúsculas, espacios y saltos de línea cuentan.</li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h4 className="font-semibold">Ejemplo: leer dos enteros e imprimir su suma</h4>
              <p className="text-muted-foreground">Entrada de ejemplo: <span className="font-mono text-foreground">3 5</span> → Salida esperada: <span className="font-mono text-foreground">8</span></p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Python 3</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`a, b = map(int, input().split())\nprint(a + b)`}</code></pre>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">JavaScript</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`const [a, b] = require("fs")\n .readFileSync(0, "utf8")\n .trim().split(" ").map(Number)\nconsole.log(a + b)`}</code></pre>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Java</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`import java.util.Scanner;\npublic class Main {\n public static void main(String[] args) {\n Scanner sc = new Scanner(System.in);\n int a = sc.nextInt(), b = sc.nextInt();\n System.out.println(a + b);\n }\n}`}</code></pre>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">C++</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`#include <iostream>\nusing namespace std;\nint main() {\n int a, b;\n cin >> a >> b;\n cout << a + b << endl;\n}`}</code></pre>
                </div>
              </div>
            </section>

            <section className="space-y-1.5">
              <h4 className="font-semibold">Ejemplo: entrada en varias líneas</h4>
              <p className="text-muted-foreground">
                Si el enunciado dice <span className="font-mono text-foreground">línea 1: 3</span>, <span className="font-mono text-foreground">línea 2: 4</span>, cada valor llega en su propio renglón de stdin — léelos con dos lecturas separadas, no como <span className="font-mono text-foreground">&quot;3 4&quot;</span> en una sola línea.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Python 3</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`a = int(input())\nb = int(input())\nprint(a + b)`}</code></pre>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">JavaScript</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`const [a, b] = require("fs")\n .readFileSync(0, "utf8")\n .trim().split("\\n").map(Number)\nconsole.log(a + b)`}</code></pre>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Java</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`import java.util.Scanner;\npublic class Main {\n public static void main(String[] args) {\n Scanner sc = new Scanner(System.in);\n int a = sc.nextInt();\n int b = sc.nextInt();\n System.out.println(a + b);\n }\n}`}</code></pre>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">C++</p>
                  <pre className="bg-muted/60 rounded-lg p-2.5 text-xs overflow-x-auto"><code>{`#include <iostream>\nusing namespace std;\nint main() {\n int a, b;\n cin >> a >> b;\n cout << a + b << endl;\n}`}</code></pre>
                </div>
              </div>
            </section>

            <section className="space-y-1.5">
              <h4 className="font-semibold">Tips rápidos</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Imprime únicamente lo que se pide — eso es lo único que lee el evaluador.</li>
                <li>• Quita cualquier <span className="font-mono text-foreground">print</span>/<span className="font-mono text-foreground">console.log</span> de depuración antes de enviar.</li>
                <li>• Si el problema espera varias líneas de salida, sepáralas con saltos de línea, igual que en el ejemplo del enunciado.</li>
                <li>• Usa <span className="text-foreground font-medium">Probar código</span> con los casos de ejemplo antes de enviar: no resta puntos ni cuenta como intento. Al enviar se revisan también los casos ocultos.</li>
                <li>• Selecciona el lenguaje correcto en el menú desplegable antes de enviar — debe coincidir con tu código.</li>
              </ul>
            </section>
          </div>
        </DialogContent>
      </Dialog>

      {ceremony && podium.length > 0 && (
        <PodiumCeremony title={competitionData.title} podium={podium} myTeamId={myTeamId} onDone={() => setCeremony(false)} />
      )}
      {/* Si la llegada cierra la competencia, solo se muestra la premiación. */}
      <GoalCelebration
        open={celebrating && !isGameOver} onClose={() => setCelebrating(false)}
        avatar={avatar} teamName={teamName} place={place} seconds={arrivalSeconds} secret={placeHidden}
      />
      <PhoneProblemDialog title={phoneProblem} path={`/competition/${idCom}`} onClose={() => setPhoneProblem(null)} />

      {/* Rules Modal */}
      <Dialog open={rulesModalOpen} onOpenChange={setRulesModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reglas de la Competencia</DialogTitle>
            <DialogDescription>Normas y condiciones del torneo</DialogDescription>
          </DialogHeader>
          {isVariable(competitionData.scoringPolicy) && (
            <div className="rounded-lg border bg-muted/50 p-3 text-sm space-y-1">
              <p className="font-semibold">Cómo se puntúa</p>
              <p className="text-muted-foreground">
                Cada equipo que resuelve antes baja el valor {competitionData.scoringPolicy.orderStep} %, hasta un mínimo del{" "}
                {competitionData.scoringPolicy.orderFloor} %. Cada fallo resta{" "}
                {failPenaltyOf(competitionData.scoringPolicy, competitionData.scoring?.easy ?? 0)} puntos.
                Resolver siempre da al menos el {competitionData.scoringPolicy.minShare} %.
              </p>
            </div>
          )}
          {!!competitionData.freezeMinutes && (
            <p className="text-sm text-muted-foreground">
              ❄️ El ranking se congela los últimos {competitionData.freezeMinutes} minutos.
            </p>
          )}
          <ul className="space-y-2 text-sm">
            {(competitionData.rules ?? []).map((rule, i) => (
              <li key={i}>• {rule}</li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  )
}
