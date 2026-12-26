"""Marcador de un equipo dentro de una competencia concreta.

Los puntos y envíos pertenecen a la pareja (competencia, equipo): un equipo es
reutilizable, y lo ganado en un evento no puede contar en el siguiente. Que no
exista el documento equivale a 0 puntos."""
from datetime import datetime

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.database import db
from app.services.schedule import start_of
from app.services.scoring import base_points, problem_points


def last_submission_time(participation: dict) -> int:
    return max((s.get("time", 0) for s in participation.get("submissions", [])), default=0)


def rank_key(participation: dict) -> tuple[int, int]:
    """Orden del marcador: más puntos y, a igualdad, terminar antes."""
    return -participation.get("points", 0), last_submission_time(participation)


def as_of(participation: dict, competition: dict, cutoff: datetime | None) -> dict:
    """El marcador tal como estaba en `cutoff` (sin cambios si es None)."""
    start = start_of(competition) if cutoff else None
    if start is None:
        return participation
    limit = (cutoff - start).total_seconds()
    submissions = [s for s in participation.get("submissions", []) if s.get("time", 0) < limit]
    return {**participation, "submissions": submissions, "points": sum(s.get("points", 0) for s in submissions)}


async def get_participation(competition: dict, team_code: str) -> dict:
    doc = await db["participations"].find_one({"competitionId": competition["id"], "teamCode": team_code})
    return await _settle_pending(competition, doc or {})


async def get_participations(competition: dict) -> dict[str, dict]:
    """Participaciones de la competencia, por código de equipo."""
    docs = await db["participations"].find({"competitionId": competition["id"]}, {"_id": 0}).to_list(None)
    return {p["teamCode"]: await _settle_pending(competition, p) for p in docs}


async def ensure_participation(competition_id: str, team_code: str) -> None:
    key = {"competitionId": competition_id, "teamCode": team_code}
    try:
        await db["participations"].update_one(
            key, {"$setOnInsert": {**key, "points": 0, "submissions": []}}, upsert=True
        )
    except DuplicateKeyError:
        pass  # Otra petición la creó a la vez.


async def record_solution(competition_id: str, team_code: str, submission: dict) -> bool:
    """Guarda la solución salvo que el equipo ya tenga ese problema resuelto en
    esta competencia. La condición va en el mismo update que escribe, así que dos
    envíos simultáneos puntúan una sola vez."""
    await ensure_participation(competition_id, team_code)
    result = await db["participations"].update_one(
        {
            "competitionId": competition_id,
            "teamCode": team_code,
            "submissions.problem": {"$ne": submission["problem"]},
        },
        {"$inc": {"points": submission["points"]}, "$push": {"submissions": submission}},
    )
    return result.modified_count == 1


async def award_solution(
    competition: dict, team_code: str, problem: dict, *, time: int, member: str, failures: int,
    solve_time: int | None = None,
) -> dict | None:
    """Registra la solución y le asigna posición y puntos. Devuelve el envío, o
    None si el equipo ya lo había resuelto.

    Sin transacciones: primero se reserva (`pending`), luego se toma posición y
    por último se suman los puntos. Cada paso se puede repetir sin efecto, así
    que si el proceso muere a mitad la siguiente lectura lo completa."""
    reserved = await record_solution(competition["id"], team_code, {
        "problem": problem["id"], "status": "AC", "time": time, "member": member,
        "points": 0, "failures": failures, "pending": True, "solveTime": solve_time,
    })
    if not reserved:
        return None
    await _settle(competition, team_code, problem["id"], failures)
    doc = await get_participation(competition, team_code)
    return next(s for s in doc["submissions"] if s["problem"] == problem["id"])


async def _take_position(competition_id: str, problem_id: str, team_code: str) -> int:
    """Posición (desde 0) del equipo entre quienes resolvieron el problema. Es una
    lista y no un contador para que repetir la llamada dé la misma posición."""
    key = {"competitionId": competition_id, "problemId": problem_id}
    try:
        await db["solve_order"].update_one(key, {"$setOnInsert": {**key, "teams": []}}, upsert=True)
    except DuplicateKeyError:
        pass
    await db["solve_order"].update_one({**key, "teams": {"$ne": team_code}}, {"$push": {"teams": team_code}})
    doc = await db["solve_order"].find_one(key)
    return doc["teams"].index(team_code)


async def _settle(competition: dict, team_code: str, problem_id: str, failures: int) -> dict | None:
    difficulty = next(
        (p.get("difficulty") for p in competition.get("problems") or [] if p.get("id") == problem_id), ""
    )
    position = await _take_position(competition["id"], problem_id, team_code)
    points = problem_points(competition, difficulty, position, failures)
    return await db["participations"].find_one_and_update(
        {
            "competitionId": competition["id"], "teamCode": team_code,
            "submissions": {"$elemMatch": {"problem": problem_id, "pending": True}},
        },
        {
            "$inc": {"points": points},
            "$set": {
                "submissions.$.points": points,
                "submissions.$.order": position + 1,
                "submissions.$.base": base_points(competition, difficulty),
            },
            "$unset": {"submissions.$.pending": ""},
        },
        projection={"_id": 0},
        return_document=ReturnDocument.AFTER,
    )


async def _settle_pending(competition: dict, participation: dict) -> dict:
    pending = [s for s in participation.get("submissions", []) if s.get("pending")]
    for sub in pending:
        await _settle(competition, participation["teamCode"], sub["problem"], sub.get("failures", 0))
    if not pending:
        return participation
    return await db["participations"].find_one(
        {"competitionId": competition["id"], "teamCode": participation["teamCode"]}, {"_id": 0}
    ) or {}
