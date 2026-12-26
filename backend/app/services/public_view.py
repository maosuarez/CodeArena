"""Vistas públicas: qué puede salir del backend hacia quien no es dueño del dato.

El código de un equipo es su invitación: quien lo conoce puede entrar. Por eso
nunca viaja en respuestas ni eventos que vean otros equipos; en su lugar se usa
un `teamId` opaco, estable y derivado del código (no requiere migrar datos)."""
import hashlib
import hmac
import os
from functools import lru_cache
from typing import Any

from app.services.schedule import freeze_cutoff, parse_dt


@lru_cache(maxsize=4096)
def public_team_id(team_code: str) -> str:
    """HMAC y no un hash simple: con solo 26^6 códigos posibles, un hash sin
    clave se revierte por fuerza bruta en segundos."""
    key = os.environ["SECRET_KEY"].encode()
    return hmac.new(key, f"team-id:{team_code}".encode(), hashlib.sha256).hexdigest()[:24]


def hide_team_codes(value: Any) -> Any:
    """Copia `value` cambiando cada clave `teamCode` por su `teamId` público."""
    if isinstance(value, dict):
        return {
            ("teamId" if k == "teamCode" else k):
            (public_team_id(v) if k == "teamCode" and v else hide_team_codes(v))
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [hide_team_codes(v) for v in value]
    return value


def problem_summary(problem: dict) -> dict:
    """Lo necesario para listar un problema, sin statement ni hidden_instructions."""
    return {k: problem.get(k) for k in ("id", "title", "difficulty", "language_ids")}


def _hide_frozen_results(competition: dict) -> dict:
    """Quita lo ocurrido tras el congelamiento: llegadas a la meta y ganador."""
    cutoff = freeze_cutoff(competition)
    if cutoff is None:
        return {**competition, "frozen": False}
    podium = [p for p in competition.get("podium") or [] if (parse_dt(p.get("finished_at")) or cutoff) < cutoff]
    return {**competition, "podium": podium, "winner": None, "winnerName": None, "completed_at": None, "frozen": True}


def competition_without_codes(competition: dict) -> dict:
    result = hide_team_codes(_hide_frozen_results(competition))
    result["teams"] = [public_team_id(code) for code in competition.get("teams") or []]
    if result.get("winner"):
        result["winner"] = public_team_id(result["winner"])
    return result


def public_competition(competition: dict) -> dict:
    """Competencia tal como la ve alguien sin sesión."""
    result = competition_without_codes(competition)
    result["problems"] = [problem_summary(p) for p in competition.get("problems") or []]
    return result
