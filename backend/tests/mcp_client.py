"""Cliente mínimo: hace el recorrido OAuth real y llama herramientas por HTTP."""
import base64
import hashlib
import json
from urllib.parse import parse_qs, urlparse

API = "http://localhost:8000/api/backend"
CALLBACK = "https://claude.ai/api/mcp/auth_callback"
VERIFIER = "v" * 50
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).decode().rstrip("=")


async def register(api, redirect: str = CALLBACK, name: str = "Claude"):
    return await api.post(f"{API}/register", json={
        "client_name": name, "redirect_uris": [redirect], "token_endpoint_auth_method": "none",
        "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"]})


async def start(api, client_id: str, redirect: str = CALLBACK, **extra) -> str:
    """Abre /authorize y devuelve el id de la solicitud pendiente."""
    response = await api.get(f"{API}/authorize", params={
        "client_id": client_id, "redirect_uri": redirect, "response_type": "code", "state": "estado",
        "code_challenge": CHALLENGE, "code_challenge_method": "S256", **extra})
    assert response.status_code == 302, response.text
    return parse_qs(urlparse(response.headers["location"]).query).get("request", [""])[0]


async def token(api, client_id: str, **form):
    return await api.post(f"{API}/token", data={"client_id": client_id, **form})


async def connect(api, admin: dict) -> dict:
    """Conecta un cliente nuevo y devuelve {client_id, access_token, refresh_token}."""
    client_id = (await register(api)).json()["client_id"]
    request_id = await start(api, client_id)
    approved = await api.post(f"{API}/agents/requests/{request_id}/approve", headers=admin)
    code = parse_qs(urlparse(approved.json()["redirect"]).query)["code"][0]
    issued = await token(api, client_id, grant_type="authorization_code", code=code, redirect_uri=CALLBACK,
                         code_verifier=VERIFIER)
    return {"client_id": client_id, **issued.json()}


class Agent:
    def __init__(self, api, access_token: str):
        self.api, self.headers = api, {
            "Authorization": f"Bearer {access_token}", "Accept": "application/json, text/event-stream",
            "MCP-Protocol-Version": "2025-11-25"}

    async def rpc(self, method: str, params: dict | None = None):
        return await self.api.post(f"{API}/mcp", headers=self.headers, json={
            "jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})

    async def raw(self, tool: str, **arguments) -> dict:
        response = await self.rpc("tools/call", {"name": tool, "arguments": arguments})
        assert response.status_code == 200, response.text
        return response.json()["result"]

    async def call(self, tool: str, **arguments):
        result = await self.raw(tool, **arguments)
        assert not result.get("isError"), result["content"][0]["text"]
        return json.loads(result["content"][0]["text"])

    async def fails(self, tool: str, **arguments) -> str:
        result = await self.raw(tool, **arguments)
        assert result.get("isError"), result
        return result["content"][0]["text"]

    async def confirm(self, pending: dict):
        assert pending["status"] == "confirmation_required"
        return await self.call("confirm_action", **pending["confirm_with"])
