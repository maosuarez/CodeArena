"""Qué hizo cada agente. Solo identifica: nunca guarda enunciados, casos ni soluciones."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from mcp.server.auth.middleware.auth_context import get_access_token

from app.database import db

KEEP_FOR = timedelta(days=180)


@dataclass(frozen=True)
class Caller:
    user_id: str
    username: str
    connection_id: str
    client_name: str

    @property
    def admin(self) -> dict:
        """El usuario tal como lo reciben las rutas de administración."""
        return {"_id": self.user_id, "username": self.username, "is_admin": True}


def current_caller() -> Caller:
    token = get_access_token()
    if token is None:
        raise RuntimeError("Herramienta llamada sin autenticación")
    return Caller(token.subject, token.claims["username"], token.claims["connectionId"], token.claims["clientName"])


async def record_action(tool: str, target: str, result: str) -> None:
    caller, now = current_caller(), datetime.now(timezone.utc)
    await db["agent_actions"].insert_one({
        "userId": caller.user_id, "username": caller.username, "connectionId": caller.connection_id,
        "clientName": caller.client_name, "action": tool, "target": target, "result": result,
        "at": now, "expiresAt": now + KEEP_FOR,
    })


async def recent_actions(limit: int = 50) -> list[dict]:
    docs = await db["agent_actions"].find(
        {}, {"_id": 0, "username": 1, "clientName": 1, "action": 1, "target": 1, "result": 1, "at": 1}
    ).sort("at", -1).to_list(limit)
    return [{**d, "at": d["at"].replace(tzinfo=timezone.utc).isoformat()} for d in docs]
