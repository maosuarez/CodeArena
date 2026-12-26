"""Vistas públicas: qué puede salir del backend hacia quien no es dueño del dato.

El código de un equipo es su invitación: quien lo conoce puede entrar. Por eso
nunca viaja en respuestas ni eventos que vean otros equipos; en su lugar se usa
un `teamId` opaco, estable y derivado del código (no requiere migrar datos)."""
import hashlib
import hmac
import os
from typing import Any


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


def competition_without_codes(competition: dict) -> dict:
    result = hide_team_codes(competition)
    result["teams"] = [public_team_id(code) for code in competition.get("teams") or []]
    if competition.get("winner"):
        result["winner"] = public_team_id(competition["winner"])
    return result


def public_competition(competition: dict) -> dict:
    """Competencia tal como la ve alguien sin sesión."""
    result = competition_without_codes(competition)
    result["problems"] = [problem_summary(p) for p in competition.get("problems") or []]
    return result
