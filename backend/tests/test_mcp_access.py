"""Conexión de agentes: OAuth, permisos, renovación y revocación."""
import asyncio
import json
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi import FastAPI

from app.database import db
from app.mcp.server import install
from conftest import make_user
from mcp_client import API, CALLBACK, VERIFIER, Agent, connect, register, start, token


@pytest.fixture
async def admin():
    return await make_user("jefe", admin=True)


async def approve(api, request_id, who):
    return await api.post(f"{API}/agents/requests/{request_id}/approve", headers=who)


async def test_challenge_leads_to_the_metadata(api):
    response = await api.post(f"{API}/mcp", json={})
    assert response.status_code == 401
    url = response.headers["www-authenticate"].split('resource_metadata="')[1].split('"')[0]
    resource = (await api.get(url)).json()
    assert resource["resource"] == f"{API}/mcp"
    server = (await api.get("http://localhost:8000/.well-known/oauth-authorization-server/api/backend")).json()
    assert server["issuer"] == resource["authorization_servers"][0] == API
    assert server["code_challenge_methods_supported"] == ["S256"]
    assert server["registration_endpoint"] == f"{API}/register"


async def test_connect_and_call(api, admin):
    session = await connect(api, admin)
    tools = (await Agent(api, session["access_token"]).rpc("tools/list")).json()["result"]["tools"]
    hints = {t["name"]: t["annotations"] for t in tools}
    assert hints["get_ranking"]["readOnlyHint"] and hints["confirm_action"]["destructiveHint"]
    assert not hints["confirm_action"]["readOnlyHint"]


async def test_nothing_is_stored_in_clear(api, admin):
    session = await connect(api, admin)
    stored = json.dumps([d async for d in db["mcp_connections"].find({})] + [d async for d in db["mcp_clients"].find({})], default=str)
    assert session["access_token"] not in stored and session["refresh_token"] not in stored
    assert json.loads((await db["mcp_clients"].find_one({}))["info"])["client_secret"] is None


@pytest.mark.parametrize("redirect,allowed", [
    (CALLBACK, True), ("http://localhost:3118/callback", True), ("http://127.0.0.1/callback", True),
    ("https://malo.example/callback", False), ("https://claude.ai.malo.example/api/mcp/auth_callback", False),
    ("http://localhost.malo.example/callback", False), ("https://claude.ai/otra", False),
])
async def test_only_known_destinations(api, redirect, allowed):
    assert (await register(api, redirect)).status_code == (201 if allowed else 400)


async def test_loopback_port_may_change(api, admin):
    client_id = (await register(api, "http://localhost:1000/callback")).json()["client_id"]
    assert await start(api, client_id, "http://localhost:2000/callback")
    other = await api.get(f"{API}/authorize", params={
        "client_id": client_id, "redirect_uri": "http://localhost:2000/otra", "response_type": "code",
        "code_challenge": "x", "code_challenge_method": "S256"})
    assert other.status_code == 400


async def test_registrations_are_limited(api):
    codes = [(await register(api)).status_code for _ in range(12)]
    assert codes[:10] == [201] * 10 and codes[-1] == 429


async def test_player_cannot_approve(api, admin):
    request_id = await start(api, (await register(api)).json()["client_id"])
    assert (await approve(api, request_id, await make_user("ana"))).status_code == 403
    assert (await approve(api, request_id, {})).status_code == 401
    assert await db["mcp_connections"].count_documents({}) == 0


async def test_only_the_browser_that_started_can_approve(api, admin):
    request_id = await start(api, (await register(api)).json()["client_id"])
    api.cookies.clear()
    assert (await approve(api, request_id, admin)).status_code == 403


async def test_consent_shows_the_destination_and_can_be_denied(api, admin):
    request_id = await start(api, (await register(api, name="Mi cliente")).json()["client_id"])
    shown = (await api.get(f"{API}/agents/requests/{request_id}", headers=admin)).json()
    assert shown == {"clientName": "Mi cliente", "destination": "claude.ai", "local": False}
    denied = (await api.post(f"{API}/agents/requests/{request_id}/deny", headers=admin)).json()["redirect"]
    assert parse_qs(urlparse(denied).query) == {"error": ["access_denied"], "state": ["estado"]}
    assert (await approve(api, request_id, admin)).status_code == 404
    assert await db["mcp_codes"].count_documents({}) == 0


async def test_code_needs_pkce_and_works_once(api, admin):
    client_id = (await register(api)).json()["client_id"]
    approved = (await approve(api, await start(api, client_id), admin)).json()["redirect"]
    form = {"grant_type": "authorization_code", "code": parse_qs(urlparse(approved).query)["code"][0], "redirect_uri": CALLBACK}
    assert (await token(api, client_id, **form, code_verifier="otro" * 12)).json()["error"] == "invalid_grant"
    results = await asyncio.gather(*(token(api, client_id, **form, code_verifier=VERIFIER) for _ in range(3)))
    assert sorted(r.status_code for r in results) == [200, 400, 400]


async def test_other_resource_is_refused(api):
    client_id = (await register(api)).json()["client_id"]
    assert not await start(api, client_id, resource="https://otro.example/mcp")


async def test_refresh_rotates_and_reuse_revokes(api, admin):
    session = await connect(api, admin)
    form = {"grant_type": "refresh_token"}
    renewed = (await token(api, session["client_id"], **form, refresh_token=session["refresh_token"])).json()
    assert renewed["refresh_token"] != session["refresh_token"]
    for access in (session["access_token"], renewed["access_token"]):  # la llamada en curso no se corta
        assert (await Agent(api, access).rpc("tools/list")).status_code == 200
    stolen = await token(api, session["client_id"], **form, refresh_token=session["refresh_token"])
    assert stolen.json()["error"] == "invalid_grant"
    assert (await Agent(api, renewed["access_token"]).rpc("tools/list")).status_code == 401
    after = await token(api, session["client_id"], **form, refresh_token=renewed["refresh_token"])
    assert after.json()["error"] == "invalid_grant"


async def test_access_expires(api, admin):
    session = await connect(api, admin)
    await db["mcp_connections"].update_one({}, {"$set": {"access.0.expiresAt": datetime.now(timezone.utc) - timedelta(seconds=1)}})
    assert (await Agent(api, session["access_token"]).rpc("tools/list")).status_code == 401


async def test_losing_admin_cuts_access(api, admin):
    session = await connect(api, admin)
    await db["users"].update_one({"username": "jefe"}, {"$set": {"is_admin": False}})
    assert (await Agent(api, session["access_token"]).rpc("tools/list")).status_code == 401


async def test_credentials_do_not_cross(api, admin):
    session = await connect(api, admin)
    web = admin["Authorization"].removeprefix("Bearer ")
    assert (await Agent(api, web).rpc("tools/list")).status_code == 401
    crossed = await api.get("/users/admin/stats", headers={"Authorization": f"Bearer {session['access_token']}"})
    assert crossed.status_code == 401


async def test_list_and_revoke(api, admin):
    session = await connect(api, admin)
    listed = (await api.get("/agents/connections", headers=admin)).json()
    assert listed["url"] == f"{API}/mcp" and [c["clientName"] for c in listed["list"]] == ["Claude"]
    url = f"/agents/connections/{listed['list'][0]['connectionId']}"
    assert (await api.delete(url, headers=await make_user("otro", admin=True))).status_code == 404
    assert (await api.delete(url, headers=admin)).status_code == 200
    assert (await Agent(api, session["access_token"]).rpc("tools/list")).status_code == 401


async def test_wrong_host_is_refused(api, admin):
    agent = Agent(api, (await connect(api, admin))["access_token"])
    agent.headers["Host"] = "malo.example"
    assert (await agent.rpc("tools/list")).status_code == 421


def test_disabled_by_default(monkeypatch):
    monkeypatch.setenv("MCP_ENABLED", "")
    app = FastAPI()
    before = len(app.router.routes)
    install(app)
    assert len(app.router.routes) == before
