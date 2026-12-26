"""El evento aguanta un aula entera y servicios externos degradados."""
import asyncio
import time
from datetime import timedelta

import pytest

from app.database import db
from app.routes.auth import create_access_token, get_password_hash
from conftest import make_competition, make_participation, make_team, make_user


async def test_a_whole_classroom_registers_from_one_ip(api, monkeypatch):
    async def cheap(password):  # bcrypt real tardaría cerca de un minuto aquí
        return "x"
    monkeypatch.setattr("app.routes.users.get_password_hash_async", cheap)
    results = [
        await api.post("/users/register", json={"username": f"a{i}", "email": f"a{i}@x.co", "password": "clave1234"})
        for i in range(200)
    ]
    assert {r.status_code for r in results} == {200}


async def test_brute_force_is_limited_per_account(api):
    for name in ("ana", "luis"):
        await make_user(name)
    await db["users"].update_many({}, {"$set": {"password": get_password_hash("clave1234")}})
    login = lambda user, password: api.post("/auth/login", data={"username": user, "password": password})
    failed = await asyncio.gather(*(login("ana", "mala") for _ in range(11)))
    assert sorted(r.status_code for r in failed) == [401] * 10 + [429]
    assert (await login("ana", "clave1234")).status_code == 429
    assert (await login("luis", "clave1234")).status_code == 200


async def test_successful_login_resets_the_counter(api):
    await make_user("ana")
    await db["users"].update_many({}, {"$set": {"password": get_password_hash("clave1234")}})
    for password in ["mala"] * 9 + ["clave1234"] + ["mala"] * 9 + ["clave1234"]:
        res = await api.post("/auth/login", data={"username": "ana", "password": password})
    assert res.status_code == 200


@pytest.mark.parametrize("minutes_left,renewed", [(100, False), (50, True)])
async def test_active_session_is_renewed(api, minutes_left, renewed):
    await make_user("ana")
    uid = str((await db["users"].find_one({"username": "ana"}))["_id"])
    token = create_access_token({"id": uid}, timedelta(minutes=minutes_left))
    res = await api.get("/users/me", headers={"Authorization": f"Bearer {token}"})
    fresh = res.headers.get("X-Refresh-Token")
    assert bool(fresh) is renewed
    if fresh:
        assert (await api.get("/users/me", headers={"Authorization": f"Bearer {fresh}"})).status_code == 200


async def test_hung_broker_does_not_delay_a_submission(api, judge, monkeypatch):
    class Hung:
        def __init__(self, **_): pass
        async def __aenter__(self): await asyncio.sleep(30)
        async def __aexit__(self, *_): return False

    monkeypatch.setattr("app.services.websocket_manager.aiomqtt.Client", Hung)
    await make_team("MINEAA")
    await make_competition(["MINEAA"])
    ana = await make_user("ana", "MINEAA")
    start = time.monotonic()
    res = await api.post("/competition/submission/comp/p1", json={"source_code": "x", "language_id": 71}, headers=ana)
    assert res.status_code == 200
    assert time.monotonic() - start < 0.6


async def test_health_reports_a_dead_database(api, monkeypatch):
    assert (await api.get("/health")).status_code == 200

    async def hang(*_, **__):
        await asyncio.sleep(30)

    monkeypatch.setattr("app.main.db", type("Down", (), {"command": staticmethod(hang)}))
    start = time.monotonic()
    assert (await api.get("/health")).status_code == 503
    assert time.monotonic() - start < 3


@pytest.mark.parametrize("path", ["/competition/private/comp", "/maze/comp/state", "/ranking/comp"])
async def test_query_count_does_not_depend_on_teams(api, path, count_queries):
    ana = await make_user("ana", "TEAM0")
    codes = [f"TEAM{i}" for i in range(60)]
    await db["maze_configs"].insert_one({
        "competitionId": "comp", "nodes": [], "doors": [], "startNodeId": "A", "goalNodeId": "B",
    })
    counts = []
    for upto in (5, 60):
        for code in codes[len(await db["teams"].distinct("code")):upto]:
            await make_team(code)
            await make_participation(code, 100)
        await db["competition"].delete_many({})
        await make_competition(codes[:upto])
        with count_queries() as seen:
            assert (await api.get(path, headers=ana)).status_code == 200
        counts.append(len(seen))
    assert counts[0] == counts[1] <= 10


async def test_prefix_and_security_headers(api):
    res = await api.get("/api/backend/health")
    assert res.status_code == 200
    assert res.headers["x-frame-options"] == "DENY" and "content-security-policy" in res.headers
