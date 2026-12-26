from pydantic import BaseModel, Field
from typing import List, Optional, Literal
from datetime import datetime

class Scoring(BaseModel):
    easy: int = Field(gt=0)
    medium: int = Field(gt=0)
    hard: int = Field(gt=0)

class ScoringPolicy(BaseModel):
    """Puntaje variable (services/scoring.py). Todo en ceros equivale a fijo."""
    orderStep: int = Field(default=5, ge=0, le=100)  # % que baja por equipo que resolvió antes
    orderFloor: int = Field(default=50, ge=0, le=100)  # % mínimo por orden
    failPenalty: Optional[int] = Field(default=None, ge=0)  # puntos por fallo; None = 10 % de un fácil
    minShare: int = Field(default=30, ge=0, le=100)  # % garantizado al resolver

class TestCase(BaseModel):
    input: str
    expected: str
    sample: bool = False  # visible para el participante; ver services/testcases.py

class Problem(BaseModel):
    id: str
    title: str
    difficulty: Literal["easy", "medium", "hard"]
    statement: str
    language_ids: List[int] = [71, 62, 54, 63]
    time_limit: float = 2.0
    memory_limit: int = 256
    hidden_instructions: Optional[str] = None

class ProblemCreate(BaseModel):
    id: Optional[str] = None
    title: str
    difficulty: Literal["easy", "medium", "hard"]
    statement: str
    language_ids: List[int] = [71, 62, 54, 63]
    time_limit: float = 2.0
    memory_limit: int = 256
    hidden_instructions: Optional[str] = None
    testCases: List[TestCase] = []

class Competition(BaseModel):
    id: Optional[str] = None
    title: str
    description: str
    maxTeamSize: int
    date: datetime
    status: Literal["active", "inactive", "completed", "upcoming"]
    duration: int
    teams: Optional[List[str]] = []
    problems: List[Problem]
    rules: List[str]
    scoring: Scoring
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None
    scoringPolicy: Optional[ScoringPolicy] = None
    freezeMinutes: Optional[int] = Field(default=None, ge=0)

class RequestCompetition(BaseModel):
    id: Optional[str] = None
    title: str
    description: str
    maxTeamSize: int = Field(ge=1, le=10)
    date: datetime
    status: Literal["active", "inactive", "completed", "upcoming"]
    duration: int = Field(gt=0)
    problems: List[ProblemCreate] = []
    problem_ids: List[str] = []
    rules: List[str]
    scoring: Scoring
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None
    scoringPolicy: Optional[ScoringPolicy] = None
    freezeMinutes: Optional[int] = Field(default=None, ge=0)

class CompetitionUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    maxTeamSize: Optional[int] = Field(default=None, ge=1, le=10)
    date: Optional[datetime] = None
    status: Optional[Literal["active", "inactive", "completed", "upcoming"]] = None
    duration: Optional[int] = Field(default=None, gt=0)
    rules: Optional[List[str]] = None
    scoring: Optional[Scoring] = None
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None
    scoringPolicy: Optional[ScoringPolicy] = None
    freezeMinutes: Optional[int] = Field(default=None, ge=0)
    problems: Optional[List[ProblemCreate]] = None
    problem_ids: Optional[List[str]] = None

class ProblemUpdate(BaseModel):
    title: Optional[str] = None
    difficulty: Optional[Literal["easy", "medium", "hard"]] = None
    statement: Optional[str] = None
    language_ids: Optional[List[int]] = None
    time_limit: Optional[float] = None
    memory_limit: Optional[int] = None
    hidden_instructions: Optional[str] = None
    testCases: Optional[List[TestCase]] = None
