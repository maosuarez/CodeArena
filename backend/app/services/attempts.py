"""Registro de cada envío con su código y veredicto.

Sirve para penalizar fallos, resolver reclamos, revisar plagio y saber si queda
algo evaluándose cuando vence el tiempo."""
import asyncio
from datetime import datetime, timedelta, timezone

from app.database import db

JUDGING = "judging"
# Una evaluación más vieja que esto murió sin terminar: la función que la corría
# ya no puede seguir viva (maxDuration de 60 s en vercel.json).
STALE_AFTER = timedelta(seconds=60)


async def start_attempt(competition_id: str, problem_id: str, team_code: str, member: str,
                        source_code: str | None, language_id: int | None, received_at: datetime):
    result = await db["attempts"].insert_one({
        "competitionId": competition_id, "problemId": problem_id, "teamCode": team_code,
        "member": member, "sourceCode": source_code, "languageId": language_id,
        "receivedAt": received_at, "verdict": JUDGING, "penalized": False,
    })
    return result.inserted_id


async def finish_attempt(attempt_id, verdict: str, penalized: bool = False) -> None:
    await db["attempts"].update_one({"_id": attempt_id}, {"$set": {"verdict": verdict, "penalized": penalized}})


async def has_attempts_in_progress(competition_id: str) -> bool:
    return await db["attempts"].find_one({
        "competitionId": competition_id, "verdict": JUDGING,
        "receivedAt": {"$gt": datetime.now(timezone.utc) - STALE_AFTER},
    }, {"_id": 1}) is not None


async def failures_before(competition_id: str, problem_id: str, team_code: str, received_at: datetime) -> int:
    """Fallos que penalizan recibidos antes que este envío. Espera a los que aún
    se evalúan: si no, mandar varias versiones a la vez saldría gratis."""
    key = {"competitionId": competition_id, "problemId": problem_id, "teamCode": team_code}
    while datetime.now(timezone.utc) - received_at < timedelta(seconds=50):
        earlier = await db["attempts"].find_one({
            **key, "verdict": JUDGING,
            "receivedAt": {"$lt": received_at, "$gt": datetime.now(timezone.utc) - STALE_AFTER},
        }, {"_id": 1})
        if earlier is None:
            break
        await asyncio.sleep(0.25)
    return await db["attempts"].count_documents({**key, "penalized": True, "receivedAt": {"$lt": received_at}})


async def failures_by_problem(competition_id: str, team_code: str) -> dict[str, int]:
    rows = await db["attempts"].aggregate([
        {"$match": {"competitionId": competition_id, "teamCode": team_code, "penalized": True}},
        {"$group": {"_id": "$problemId", "n": {"$sum": 1}}},
    ]).to_list(None)
    return {r["_id"]: r["n"] for r in rows}
