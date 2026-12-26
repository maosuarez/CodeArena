"""Datos con los que se presenta el podio. Se calculan al leer: así también los
tienen las competencias que terminaron antes de que existieran."""
from datetime import datetime

from app.database import db
from app.services.participations import as_of, rank_key
from app.services.public_view import public_team_id


async def podium_details(
    podium: list[dict], competition: dict, participations: dict[str, dict], cutoff: datetime | None,
) -> list[dict]:
    """Añade a cada puesto avatar, color, puntos y si se ganó llegando a la meta.

    `podium` es el que ya se puede mostrar, con `teamId`: no se añade ningún puesto.
    Los puntos son los del corte si el ranking está congelado."""
    ids = {public_team_id(p["teamCode"]): p["teamCode"] for p in competition.get("podium") or [] if p.get("teamCode")}
    teams = {
        t["code"]: t async for t in db["teams"].find(
            {"code": {"$in": list(ids.values())}}, {"_id": 0, "code": 1, "avatar": 1, "color": 1})
    }
    # Los puestos por puntos se asignan al cerrar y llevan esa misma hora (ver `reopened_fields`).
    closed_at = competition.get("completed_at")
    detailed = []
    for place in podium:
        code = ids.get(place.get("teamId"), "")
        team = teams.get(code, {})
        detailed.append({
            **place,
            "avatar": team.get("avatar", ""),
            "color": team.get("color", ""),
            "points": as_of(participations.get(code, {}), competition, cutoff).get("points", 0),
            "byMaze": place.get("finished_at") != closed_at,
        })
    return detailed


def final_place(competition: dict, participations: dict[str, dict], team_code: str) -> int:
    """Puesto final de un equipo: primero el podio y después el resto por puntos."""
    crowned = [p.get("teamCode") for p in competition.get("podium") or []]
    if team_code in crowned:
        return crowned.index(team_code) + 1
    mine = rank_key(participations.get(team_code, {}))
    others = [c for c in competition.get("teams") or [] if c not in crowned and c != team_code]
    return len(crowned) + 1 + sum(rank_key(participations.get(c, {})) < mine for c in others)
