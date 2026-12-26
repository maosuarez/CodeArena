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
})

from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.database import client as mongo_client, db, ensure_indexes
from app.main import app
from app.routes.auth import create_access_token
from app.services.websocket_manager import MQTTManager


@pytest.fixture(scope="session", autouse=True)
async def _database():
    await ensure_indexes()
    yield
    await mongo_client.drop_database(db.name)


@pytest.fixture(autouse=True)
async def _clean():
    for name in ("users", "teams", "competition", "testcases", "maze_configs", "maze_progress"):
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


async def make_user(username: str, team_code: str = "") -> dict:
    """Crea un usuario y devuelve sus cabeceras de autorización."""
    result = await db["users"].insert_one({
        "username": username,
        "email": f"{username}@example.com",
        "password": "x",
        "teamCode": team_code,
        "is_admin": False,
    })
    token = create_access_token({"id": str(result.inserted_id)})
    return {"Authorization": f"Bearer {token}"}


async def make_team(code: str, members: int = 1, max_members: int = 3, **extra) -> None:
    await db["teams"].insert_one({
        "code": code, "teamName": f"Equipo {code.lower()}", "avatar": "", "color": "#fff",
        "maxMembers": max_members, "currentMembers": members, "points": 0, "submissions": [],
        **extra,
    })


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
    return "comp"
