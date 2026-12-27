import logging
from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.database import db
from app.routes.auth import require_admin
from app.services.competition_lifecycle import sync_competition_status
from app.services.participations import as_of, get_participations, last_submission_time, rank_key
from app.services.podium import podium_details
from app.services.public_view import competition_without_codes, hide_team_codes
from app.services.schedule import end_of, freeze_cutoff, freeze_start

logger = logging.getLogger(__name__)

router = APIRouter()

# Con un solo problema resuelto, "sin fallos" o "más resueltos" no dicen nada.
MIN_SOLVES_FOR_FLAWLESS = 2


def format_seconds(seconds: int) -> str:
    return str(timedelta(seconds=seconds))


def get_time_remaining(end: datetime | None) -> str:
    if end is None:
        return "Fecha inválida"
    remaining = max(0, int((end - datetime.now(timezone.utc)).total_seconds()))
    return f"{remaining // 3600:02}:{remaining % 3600 // 60:02}:{remaining % 60:02}"


def _first_solvers(participations: dict[str, dict]) -> dict[str, str]:
    """Equipo que resolvió primero cada problema."""
    first: dict[str, tuple] = {}
    for code, p in participations.items():
        for s in p.get("submissions", []):
            key = (s.get("order", 1), s.get("time", 0), code)
            if s["problem"] not in first or key < first[s["problem"]]:
                first[s["problem"]] = key
    return {problem: key[-1] for problem, key in first.items()}


def _achievements(code: str, submissions: list[dict], firsts: Counter, most_solved: int) -> list[str]:
    """Logros sacados de hechos: la misma tabla da siempre los mismos logros."""
    earned = []
    if firsts[code]:
        earned.append("🚀-primero-en-resolver")
    if len(submissions) >= MIN_SOLVES_FOR_FLAWLESS and all(s.get("failures") == 0 for s in submissions):
        earned.append("🎯-sin-fallos")
    if len(submissions) >= MIN_SOLVES_FOR_FLAWLESS and len(submissions) == most_solved:
        earned.append("🔥-más-resueltos")
    return earned


async def _build_ranking(competitionId: str, real: bool) -> dict:
    competition = await db["competition"].find_one(
        {"id": competitionId}, {"_id": 0, "problems.statement": 0, "problems.hidden_instructions": 0}
    )
    if not competition:
        raise HTTPException(status_code=404, detail="Competencia no encontrada")
    # Si el tiempo ya venció y nadie llegó a la meta del laberinto, corona
    # al líder en puntos.
    competition = await sync_competition_status(competition)
    cutoff = freeze_cutoff(competition)
    if real:
        shown_cutoff, public = None, {**hide_team_codes(competition), "frozen": cutoff is not None}
    else:
        shown_cutoff, public = cutoff, competition_without_codes(competition)

    titles = {p["id"]: p["title"] for p in competition.get("problems") or []}
    team_codes = competition.get("teams") or []
    teams = await db["teams"].find({"code": {"$in": team_codes}}).to_list(None)
    members: dict[str, list[str]] = {}
    async for u in db["users"].find({"teamCode": {"$in": team_codes}}, {"_id": 0, "username": 1, "teamCode": 1}):
        members.setdefault(u["teamCode"], []).append(u["username"])

    codes = {t["code"] for t in teams}
    everyone = await get_participations(competition)
    participations = {code: as_of(p, competition, shown_cutoff) for code, p in everyone.items() if code in codes}
    firsts = Counter(_first_solvers(participations).values())
    most_solved = max((len(p.get("submissions", [])) for p in participations.values()), default=0)
    latest = max((last_submission_time(p) for p in participations.values()), default=0)

    rankings = []
    for team in sorted(teams, key=lambda t: rank_key(participations.get(t["code"], {}))):
        code = team["code"]
        participation = participations.get(code, {})
        submissions = sorted(participation.get("submissions", []), key=lambda s: s.get("time", 0))
        last = submissions[-1] if submissions else None
        rankings.append({
            "id": str(team["_id"]),
            "name": team.get("teamName", ""),
            "avatar": team.get("avatar", ""),
            "color": team.get("color", "#ccc"),
            "members": members.get(code, []),
            "points": participation.get("points", 0),
            "solves": len(submissions),
            "totalTime": format_seconds(last["time"] if last else 0),
            "lastSolve": titles.get(last["problem"], "") if last else "",
            # Desde que quien lo resolvió abrió el problema; None si no se midió.
            "lastSolveTime": format_seconds(last["solveTime"]) if last and last.get("solveTime") is not None else None,
            "isLastSolver": bool(last) and last["time"] == latest,
            "achievements": _achievements(code, submissions, firsts, most_solved),
        })

    end, frozen_at = end_of(competition), freeze_start(competition)
    return {"ranking": rankings, "competition": {
        "title": competition.get("title", ""),
        "teams": len(team_codes),
        "totalSolved": sum(r["solves"] for r in rankings),
        "resTime": get_time_remaining(end),
        "endTime": end.isoformat() if end else None,
        "status": competition.get("status"),
        "resultsPending": competition.get("resultsPending", False),
        "frozen": public["frozen"],
        "frozenAt": frozen_at.isoformat() if frozen_at else None,
        "podium": await podium_details(public.get("podium") or [], competition, everyone, shown_cutoff),
        "winner": public.get("winner"),
        "winnerName": public.get("winnerName"),
    }}


@router.get("/{competitionId}")
async def get_competition_ranking(competitionId: str):
    # Ya es JSON puro: se evita el recorrido de jsonable_encoder, que con 60
    # equipos es buena parte del coste de la lectura más pedida.
    return JSONResponse(await _build_ranking(competitionId, real=False))


@router.get("/{competitionId}/real")
async def get_real_ranking(competitionId: str, _user: dict = Depends(require_admin)):
    """El marcador verdadero, también durante el congelamiento. No es público."""
    return await _build_ranking(competitionId, real=True)
