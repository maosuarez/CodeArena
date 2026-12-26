import logging
from datetime import datetime, timezone

from app.database import db
from app.services.attempts import has_attempts_in_progress
from app.services.participations import get_participations, rank_key
from app.services.schedule import compute_effective_status, end_of, freeze_cutoff
from app.services.websocket_manager import manager

logger = logging.getLogger(__name__)


async def count_participants(competition: dict) -> int:
    """Personas en los equipos inscritos. Se guarda al cerrar, porque después los
    equipos cambian de integrantes y ya no se podría saber."""
    return await db["users"].count_documents(
        {"teamCode": {"$in": competition.get("teams") or []}, "is_admin": {"$ne": True}}
    )


async def finalize_competition(competition: dict, force: bool = False) -> dict:
    """If a competition's end time has passed, crown the points leaders — sorted
    by points DESC then time ASC, per the platform's ranking rule. Any teams that
    reached the maze goal before time ran out keep their earned podium spot; only
    the remaining slots (up to 3 total) are filled by points, and never with a
    team that scored nothing. Waits (returning without closing) while submissions
    received in time are still being judged, so the result is final once
    published. `force` closes early, for an admin ending the event by hand.
    Idempotent and safe under concurrent calls: the update only applies once, and
    a losing race just re-reads whatever the winner wrote."""
    if competition.get("status") in ("completed", "inactive"):
        return competition

    end_time = end_of(competition)
    if not force and (not end_time or datetime.now(timezone.utc) <= end_time):
        return competition
    if not force and await has_attempts_in_progress(competition["id"]):
        return competition

    podium = list(competition.get("podium") or [])
    crowned = {p.get("teamCode") for p in podium}
    participations = await get_participations(competition)
    names = {
        t["code"]: t.get("teamName", "Equipo")
        async for t in db["teams"].find({"code": {"$in": competition.get("teams") or []}}, {"code": 1, "teamName": 1})
    }
    ranked = sorted(
        (code for code in names if code not in crowned and participations.get(code, {}).get("points", 0) > 0),
        key=lambda code: rank_key(participations[code]),
    )
    # `finished_at` igual a `completed_at` distingue los puestos asignados por
    # tiempo de los ganados en el laberinto (ver `reopened_fields`).
    now_iso = datetime.now(timezone.utc).isoformat()
    podium += [
        {"teamCode": code, "teamName": names[code], "finished_at": now_iso}
        for code in ranked[:max(0, 3 - len(podium))]
    ]
    update_fields = {
        "status": "completed",
        "completed_at": now_iso,
        "podium": podium,
        "winner": podium[0]["teamCode"] if podium else None,
        "winnerName": podium[0]["teamName"] if podium else None,
        "participants": await count_participants(competition),
    }

    result = await db["competition"].update_one(
        {"id": competition["id"], "status": {"$ne": "completed"}},
        {"$set": update_fields},
    )
    if result.modified_count == 1:
        competition = {**competition, **update_fields}
        await announce_end(competition, reason="time_expired")
    else:
        # Lost the race (maze-goal path or a concurrent call finalized it
        # first) — reflect whatever actually ended up persisted.
        fresh = await db["competition"].find_one({"id": competition["id"]}, {"_id": 0})
        if fresh:
            competition = fresh
    return competition


async def announce_end(competition: dict, **data) -> None:
    if freeze_cutoff(competition) is not None:
        await manager.broadcast(competition["id"], {"event": "competition_ended", "data": {}})
        return
    await manager.broadcast(competition["id"], {
        "event": "game_over",
        "data": {
            "podium": competition.get("podium") or [],
            "teamCode": competition.get("winner"),
            "teamName": competition.get("winnerName"),
            **data,
        },
    })


def reopened_fields(competition: dict) -> dict:
    """Lo que hay que escribir al reabrir una competencia terminada: se retiran los
    puestos asignados por tiempo y se conservan los ganados en el laberinto."""
    completed_at = competition.get("completed_at")
    return {
        "podium": [p for p in competition.get("podium") or [] if p.get("finished_at") != completed_at],
        "winner": None, "winnerName": None, "completed_at": None, "resultsRevealed": False,
    }


async def sync_competition_status(competition: dict) -> dict:
    """One-stop call for read paths: finalizes by time if needed, then stamps
    the returned dict's `status` with the effective value so callers never have
    to re-derive it (and stale "active" past end_time never leaks out)."""
    stored = competition.get("status")
    competition = await finalize_competition(competition)
    competition["status"] = compute_effective_status(competition)
    # Terminó pero aún se evalúa algo recibido a tiempo: el podio saldrá enseguida.
    competition["resultsPending"] = (
        competition["status"] == "completed" and stored != "completed" and not competition.get("completed_at")
    )
    return competition
