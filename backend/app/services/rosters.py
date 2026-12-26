"""Reglas sobre la plantilla de un equipo respecto a sus competencias."""
from fastapi import HTTPException

from app.database import db
from app.services.schedule import compute_effective_status

_FIELDS = {"_id": 0, "title": 1, "status": 1, "date": 1, "start_time": 1, "end_time": 1, "duration": 1, "maxTeamSize": 1}


async def _open_competitions(team_code: str) -> list[tuple[str, dict]]:
    docs = await db["competition"].find(
        {"teams": team_code, "status": {"$nin": ["completed", "inactive"]}}, _FIELDS
    ).to_list(None)
    return [(compute_effective_status(c), c) for c in docs]


async def require_unlocked(team_code: str | None) -> None:
    """Rechaza el cambio si el equipo está compitiendo: quien se cambia a mitad de
    un evento se lleva las soluciones."""
    if not team_code:
        return
    for status, comp in await _open_competitions(team_code):
        if status == "active":
            raise HTTPException(
                status_code=400,
                detail=f"No se puede cambiar de equipo mientras «{comp.get('title')}» está en curso. "
                       "Si es necesario, pídeselo a un administrador.",
            )


async def require_room(team_code: str, new_size: int) -> None:
    """Rechaza crecer por encima del máximo de una competencia ya inscrita."""
    for status, comp in await _open_competitions(team_code):
        if status == "upcoming" and new_size > comp.get("maxTeamSize", new_size):
            raise HTTPException(
                status_code=400,
                detail=f"El equipo está inscrito en «{comp.get('title')}», que admite "
                       f"máximo {comp['maxTeamSize']} integrantes",
            )
