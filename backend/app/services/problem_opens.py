"""Primera vez que cada participante abre un problema. Solo informa cuánto tardó
en resolverlo: no afecta puntos ni desempates."""
from datetime import datetime, timezone

from pymongo.errors import DuplicateKeyError

from app.database import db


def _key(competition_id: str, problem_id: str, username: str) -> dict:
    # El _id compuesto da unicidad sin un índice adicional.
    return {"competitionId": competition_id, "problemId": problem_id, "username": username}


async def record_open(competition_id: str, problem_id: str, username: str) -> None:
    key = _key(competition_id, problem_id, username)
    try:
        await db["problem_opens"].insert_one({
            "_id": key, "competitionId": competition_id, "openedAt": datetime.now(timezone.utc),
        })
    except DuplicateKeyError:
        pass  # Ya lo había abierto: cuenta la primera vez.


async def seconds_since_open(competition_id: str, problem_id: str, username: str, now: datetime) -> int | None:
    doc = await db["problem_opens"].find_one({"_id": _key(competition_id, problem_id, username)})
    if not doc:
        return None
    opened_at = doc["openedAt"].replace(tzinfo=timezone.utc)
    return max(0, int((now - opened_at).total_seconds()))
