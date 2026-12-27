"""Tests de integración contra un MongoDB real: lo que se prueba son updates
atómicos, y un mock no reproduce esa semántica.

Usa MONGO_TEST_URL (por defecto localhost:27018) e ignora MONGO_URL a propósito,
para que un backend/.env con Atlas nunca acabe siendo la base de los tests."""
import os
import uuid

os.environ.update({
    "MONGO_URL": os.getenv("MONGO_TEST_URL", "mongodb://localhost:27018"),
    "MONGO_DB": f"codearena_test_{uuid.uuid4().hex[:8]}",
    "MONGO_TIMEOUT_MS": "3000",
    "SECRET_KEY": "test-secret",
    "JUDGE0_API_KEY": "test-key",
    "MCP_ENABLED": "1",
    "PUBLIC_BASE_URL": "http://localhost:3000",
    "PUBLIC_API_URL": "http://localhost:8000/api/backend",
})

from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from pymongo import monitoring


class _CommandLog(monitoring.CommandListener):
    """Consultas enviadas a Mongo. Se registra antes de crear el cliente."""
    names: list[str] | None = None

    def started(self, event):
        if self.names is not None:
            self.names.append(event.command_name)

    def succeeded(self, event): ...

    def failed(self, event): ...


_commands = _CommandLog()
monitoring.register(_commands)

from app.database import client as mongo_client, db, ensure_indexes
from app.main import app
from app.routes.auth import create_access_token
from app.services.judge0 import Verdict


@pytest.fixture(scope="session", autouse=True)
async def _database():
    await ensure_indexes()
    yield
    await mongo_client.drop_database(db.name)


@pytest.fixture(autouse=True)
async def _clean():
    for name in ("users", "teams", "competition", "testcases", "maze_configs", "maze_progress", "participations", "problems",
                 "competition_testcases", "solve_order", "attempts", "login_attempts", "problem_opens",
                 "competition_drafts", "reference_solutions", "mcp_clients", "mcp_requests", "mcp_codes",
                 "mcp_connections", "mcp_confirmations", "agent_actions"):
        await db[name].delete_many({})


@pytest.fixture(autouse=True)
def published(monkeypatch):
    """Mensajes MQTT tal como saldrían al broker: (topic, payload JSON)."""
    sent: list[tuple[str, str]] = []

    class FakeClient:
        def __init__(self, **_):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def publish(self, topic, payload, qos=0):
            sent.append((topic, payload))

    monkeypatch.setattr("app.services.websocket_manager.aiomqtt.Client", FakeClient)
    return sent


@pytest.fixture
async def api():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


@pytest.fixture
def count_queries():
    @contextmanager
    def record():
        _commands.names = []
        try:
            yield _commands.names
        finally:
            _commands.names = None
    return record


@pytest.fixture
def judge(monkeypatch):
    """Fija el veredicto del juez: `judge("wrong", case=2)`. Sin llamarlo, acepta."""
    state = {"verdict": Verdict("accepted")}

    async def fake(**_):
        if isinstance(state["verdict"], Exception):
            raise state["verdict"]
        return state["verdict"]

    def configure(kind, case: int = 0):
        state["verdict"] = kind if isinstance(kind, Exception) else Verdict(kind, f"Caso {case}", case)

    monkeypatch.setattr("app.routes.competition.judge_submission", fake)
    return configure


async def make_user(username: str, team_code: str = "", admin: bool = False) -> dict:
    """Crea un usuario y devuelve sus cabeceras de autorización."""
    result = await db["users"].insert_one({
        "username": username,
        "email": f"{username}@example.com",
        "password": "x",
        "teamCode": team_code,
        "is_admin": admin,
    })
    token = create_access_token({"id": str(result.inserted_id)})
    return {"Authorization": f"Bearer {token}"}


async def make_team(code: str, members: int = 1, max_members: int = 3, **extra) -> None:
    await db["teams"].insert_one({
        "code": code, "teamName": f"Equipo {code.lower()}", "avatar": "", "color": "#fff",
        "maxMembers": max_members, "currentMembers": members,
        **extra,
    })


async def make_participation(code: str, points: int = 0, problem: str = "p1", time: int = 60, competition: str = "comp") -> None:
    """Marcador de un equipo; con puntos, lleva un envío que los justifica."""
    await db["participations"].insert_one({
        "competitionId": competition, "teamCode": code, "points": points,
        "submissions": [{"problem": problem, "status": "AC", "time": time, "member": "x", "points": points}] if points else [],
    })


async def score(code: str, competition: str = "comp") -> tuple[int, int]:
    """(puntos, problemas resueltos) guardados para un equipo."""
    doc = await db["participations"].find_one({"competitionId": competition, "teamCode": code})
    return (doc["points"], len(doc["submissions"])) if doc else (0, 0)


async def make_competition(teams=(), starts_in_minutes: int = -10, **extra) -> str:
    start = datetime.now(timezone.utc) + timedelta(minutes=starts_in_minutes)
    await db["competition"].insert_one({
        "id": "comp", "title": "Copa", "description": "", "maxTeamSize": 3,
        "date": start.isoformat(), "status": "active", "duration": 60, "teams": list(teams),
        "problems": [{
            "id": "p1", "title": "Suma", "difficulty": "easy", "language_ids": [71],
            "statement": "ENUNCIADO-SECRETO", "hidden_instructions": "SENUELO-SECRETO",
        }],
        "rules": [], "scoring": {"easy": 100, "medium": 200, "hard": 300},
        **extra,
    })
    return extra.get("id", "comp")
