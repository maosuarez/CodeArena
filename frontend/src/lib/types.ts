
export interface User {
  id: string
  username: string
  email: string
  teamCode: string
  is_admin: boolean
}

export interface Submission {
  id: string;
  problem: string;
  status: "AC" | "WA" | "TLE";
  time: number;
  member: string;
  points: number
  /** Desglose; falta en los envíos anteriores al puntaje variable. */
  order?: number
  failures?: number
  base?: number
  /** Segundos desde que quien lo resolvió abrió el problema. */
  solveTime?: number | null
}

/** Cuánto vale ahora un problema para el equipo del usuario. */
export interface ProblemValue {
  base: number
  current: number
  solvedBy: number
  failures: number
  failPenalty: number
  solved: boolean
}

/** Puntaje variable. Porcentajes de la base, salvo `failPenalty` (puntos; null = 10 % de un fácil). */
export interface ScoringPolicy {
  orderStep: number
  orderFloor: number
  failPenalty?: number | null
  minShare: number
}

export interface TeamCode {
  id: string
  code: string
  teamName: string
  avatar: string
  color: string
  maxMembers: number
  currentMembers: number
  creatorUsername?: string
}

export interface Problem {
  id: string
  title: string
  difficulty: "easy" | "medium" | "hard"
  statement: string
  language_ids: number[]
  time_limit?: number
  memory_limit?: number
  hidden_instructions?: string
  value?: ProblemValue
}

export interface TestCase {
  input: string
  expected: string
  /** Visible para el participante. Sin ninguno marcado, lo es el primero. */
  sample?: boolean
}

// Problem-bank entry: same shape as Problem, plus its test cases (admin-only, never
// exposed through competition endpoints).
export interface BankProblem extends Problem {
  testCases?: TestCase[]
}

export interface Competition {
  id: string;
  title: string;
  description: string;
  date: Date;
  status: "active" | "inactive" | "completed" | "upcoming";
  duration: number;
  /** Ids públicos (`teamId`), nunca códigos de invitación. */
  teams: string[];
  maxTeamSize: number
  /** Sin `statement` en los endpoints públicos ni antes de que empiece. */
  problems: Problem[];
  rules: string[];
  scoring: {
    easy: number;
    medium: number;
    hard: number;
  };
  start_time?: string;
  end_time?: string;
  winner?: string;
  winnerName?: string;
  /** Personas que compitieron. Falta en las que cerraron antes de guardarse. */
  participants?: number;
  podium?: PodiumEntry[];
  scoringPolicy?: ScoringPolicy | null;
  freezeMinutes?: number;
  /** Lo ocurrido tras el congelamiento está oculto. */
  frozen?: boolean;
  resultsPending?: boolean;
  resultsRevealed?: boolean;
}

export interface PodiumEntry {
  teamId: string;
  teamName: string;
  finished_at?: string;
  avatar: string;
  color: string;
  points: number;
  /** Ganó el puesto llegando a la meta; si no, por puntos. */
  byMaze: boolean;
}

export const LANGUAGE_NAMES: Record<number, string> = {
  71: "Python 3",
  62: "Java",
  54: "C++",
  63: "JavaScript",
}

// Maze types
export interface MazeNode {
  id: string
  label: string
  x: number
  y: number
}

export interface MazeDoor {
  id: string
  from_node: string
  to_node: string
  cost: number
  label: string
}

export interface MazeConfig {
  competitionId: string
  nodes: MazeNode[]
  doors: MazeDoor[]
  startNodeId: string
  goalNodeId: string
  fogOfWar: boolean
  /** Solo con fogOfWar: la meta no se revela como tal hasta que el equipo llega. */
  hiddenGoal: boolean
}

export interface TeamMazeState {
  teamId: string
  teamName: string
  avatar: string
  currentNodeId: string | null
  unlockedDoors: string[]
  spentPoints: number
  earnedPoints: number
  availablePoints: number
}

export interface MazeState {
  config: MazeConfig
  teams: TeamMazeState[]
  frozen?: boolean
}
