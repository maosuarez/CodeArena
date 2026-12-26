"""Tiempos de una competencia: inicio, fin, estado efectivo y congelamiento.

Todo se calcula a partir de las fechas guardadas, sin tareas programadas: en
serverless nada garantiza que algo se ejecute justo a una hora."""
from datetime import datetime, timedelta, timezone

DEFAULT_FREEZE_MINUTES = 30


def parse_dt(value) -> datetime | None:
    if not value:
        return None
    try:
        dt = value if isinstance(value, datetime) else datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, TypeError, AttributeError):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def start_of(competition: dict) -> datetime | None:
    return parse_dt(competition.get("start_time") or competition.get("date"))


def end_of(competition: dict) -> datetime | None:
    end_time = parse_dt(competition.get("end_time"))
    if end_time:
        return end_time
    start = start_of(competition)
    duration = competition.get("duration") or 0
    if start and duration:
        return start + timedelta(minutes=duration)
    return None


def compute_effective_status(competition: dict, now: datetime | None = None) -> str:
    """Derives the real-time status from start/end time instead of trusting the
    stored `status`, which is only ever written manually (on create/edit) or by
    the maze-goal / time-expiry finalizers — nothing else keeps it in sync as
    time passes. Explicit terminal/hidden states are always respected."""
    stored = competition.get("status")
    if stored in ("completed", "inactive"):
        return stored

    now = now or datetime.now(timezone.utc)
    start = start_of(competition)
    end = end_of(competition)

    if end and now > end:
        return "completed"
    if start and now < start:
        return "upcoming"
    if start:
        return "active"
    return stored or "upcoming"


def freeze_start(competition: dict) -> datetime | None:
    """Hora a la que se congela el ranking, o None si no se congela."""
    minutes = competition.get("freezeMinutes") or 0
    end = end_of(competition)
    return end - timedelta(minutes=minutes) if minutes > 0 and end else None


def freeze_cutoff(competition: dict, now: datetime | None = None) -> datetime | None:
    """El corte vigente: nada posterior a él puede verse. None si los resultados
    son públicos (aún no se congela, ya se revelaron, o la competencia terminó
    antes de llegar al congelamiento)."""
    cutoff = freeze_start(competition)
    if cutoff is None or competition.get("resultsRevealed"):
        return None
    if (now or datetime.now(timezone.utc)) < cutoff:
        return None
    completed_at = parse_dt(competition.get("completed_at"))
    if completed_at and completed_at < cutoff:
        return None
    return cutoff
