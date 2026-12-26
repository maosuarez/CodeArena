"""Quién puede participar, cuándo se cierra una competencia y qué se rechaza."""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app.database import db
from app.services.testcases import snapshot_cases
from conftest import make_competition, make_participation, make_team, make_user, score

BODY = {"source_code": "print(1)", "language_id": 71}
URL = "/competition/submission/comp/p1"
CASES = [{"input": "1 2", "expected": "3", "sample": False}]
NEW_TEAM = {"teamName": "Nuevo", "maxMembers": 2, "avatar": "", "color": "#fff"}


def soon(**delta) -> str:
    return (datetime.now(timezone.utc) + timedelta(**delta)).isoformat()


def draft(**extra) -> dict:
    return {
        "title": "Copa", "description": "", "maxTeamSize": 3, "date": soon(minutes=5), "status": "active",
        "duration": 120, "rules": [], "scoring": {"easy": 100, "medium": 200, "hard": 300},
        "problems": [{"id": "p1", "title": "Suma", "difficulty": "easy", "statement": "x", "testCases": CASES}],
        **extra,
    }


# ─── Plantilla ───────────────────────────────────────────────────────────────

@pytest.mark.parametrize("starts_in,code", [(-10, 400), (60, 200)])
@pytest.mark.parametrize("method,path,json", [
    ("POST", "/teams/join", {"teamCode": "OTHERB"}),
    ("POST", "/teams/create", NEW_TEAM),
    ("DELETE", "/teams/delete", None),
    ("DELETE", "/teams/disband", None),
])
async def test_roster_is_locked_during_the_competition(api, method, path, json, starts_in, code):
    await make_team("MINEAA", creatorUsername="ana")
    await make_team("OTHERB")
    await make_competition(["MINEAA"], starts_in_minutes=starts_in)
    res = await api.request(method, path, json=json, headers=await make_user("ana", "MINEAA"))
    assert res.status_code == code


async def test_nobody_joins_a_competing_team(api):
    await make_team("MINEAA")
    await make_competition(["MINEAA"])
    res = await api.post("/teams/join", json={"teamCode": "MINEAA"}, headers=await make_user("ana"))
    assert res.status_code == 400 and "en curso" in res.json()["detail"]


async def test_admin_can_move_a_member_anytime(api):
    await make_team("MINEAA", members=2)
    await make_team("OTHERB")
    await make_team("FULLCC", members=3)
    await make_competition(["MINEAA"])
    root, ana = await make_user("root", admin=True), await make_user("ana", "MINEAA")
    uid = str((await db["users"].find_one({"username": "ana"}))["_id"])
    move = lambda code, who=root: api.put(f"/users/admin/{uid}/team", json={"teamCode": code}, headers=who)
    assert (await move("OTHERB", ana)).status_code == 403
    assert (await move("FULLCC")).status_code == 400
    assert (await move("OTHERB")).status_code == 200
    sizes = {t["code"]: t["currentMembers"] async for t in db["teams"].find()}
    assert sizes == {"MINEAA": 1, "OTHERB": 2, "FULLCC": 3}
    assert (await move("")).status_code == 200
    assert (await db["users"].find_one({"username": "ana"}))["teamCode"] == ""


async def test_admin_cannot_play(api):
    await make_team("MINEAA")
    await make_competition([])
    root = await make_user("root", admin=True)
    team = {"teamName": "Nuevo", "maxMembers": 3, "avatar": "🚀", "color": "blue"}
    for path, body in [
        ("/teams/create", team),
        ("/teams/join", {"teamCode": "MINEAA"}),
        ("/competition/join", {"teamCode": "MINEAA", "competitionId": "comp"}),
    ]:
        res = await api.post(path, json=body, headers=root)
        assert res.status_code == 403 and "administrador" in res.json()["detail"], path
    assert await db["teams"].count_documents({}) == 1
    assert (await db["competition"].find_one({"id": "comp"}))["teams"] == []
    assert not (await db["users"].find_one({"username": "root"})).get("teamCode")


# ─── Inscripción ─────────────────────────────────────────────────────────────

@pytest.mark.parametrize("extra,starts_in,size,code", [
    ({}, 60, 3, 200), ({}, -10, 1, 200), ({"maxTeamSize": 2}, 60, 3, 400),
    ({}, -120, 1, 400), ({"status": "inactive"}, 60, 1, 400), ({"status": "completed"}, -10, 1, 400),
])
async def test_enrolment_rules(api, extra, starts_in, size, code):
    await make_team("MINEAA", members=size)
    users = [await make_user(f"u{i}", "MINEAA") for i in range(size)]
    await make_competition(starts_in_minutes=starts_in, **extra)
    res = await api.post(
        "/competition/join", json={"teamCode": "MINEAA", "competitionId": "comp"}, headers=users[0]
    )
    assert res.status_code == code
    assert (await db["competition"].find_one({"id": "comp"}))["teams"] == (["MINEAA"] if code == 200 else [])


async def test_team_cannot_outgrow_a_competition_after_enrolling(api):
    await make_team("MINEAA", members=1)
    await make_competition(["MINEAA"], starts_in_minutes=60, maxTeamSize=1)
    res = await api.post("/teams/join", json={"teamCode": "MINEAA"}, headers=await make_user("ana"))
    assert res.status_code == 400


@pytest.mark.parametrize("path,json", [
    ("/competition/comp/cheer", {"message": "va"}), ("/maze/comp/unlock", {"door_id": "d"}),
])
async def test_only_enrolled_teams_cheer_or_play(api, path, json):
    await make_team("MINEAA")
    await make_competition()
    await db["maze_configs"].insert_one({
        "competitionId": "comp", "nodes": [], "startNodeId": "A", "goalNodeId": "B",
        "doors": [{"id": "d", "from_node": "A", "to_node": "B", "cost": 0}],
    })
    assert (await api.post(path, json=json, headers=await make_user("ana", "MINEAA"))).status_code == 403


# ─── Cierre ──────────────────────────────────────────────────────────────────

async def test_podium_waits_for_submissions_received_in_time(api, monkeypatch):
    from app.services.judge0 import Verdict
    await make_team("MINEAA")
    await make_team("RIVALB")
    await make_competition(["MINEAA", "RIVALB"], end_time=soon(seconds=0.4))
    await make_participation("RIVALB", 50, problem="p0")
    release = asyncio.Event()

    async def slow(**_):
        await release.wait()
        return Verdict("accepted")

    monkeypatch.setattr("app.routes.competition.judge_submission", slow)
    flying = asyncio.create_task(api.post(URL, json=BODY, headers=await make_user("ana", "MINEAA")))
    await asyncio.sleep(0.7)

    waiting = (await api.get("/ranking/comp")).json()["competition"]
    assert (waiting["status"], waiting["resultsPending"], waiting["podium"]) == ("completed", True, [])
    release.set()
    assert (await flying).status_code == 200
    closed = (await api.get("/ranking/comp")).json()["competition"]
    assert closed["resultsPending"] is False
    assert [p["teamName"] for p in closed["podium"]] == ["Equipo mineaa", "Equipo rivalb"]


async def test_dead_evaluation_does_not_block_closing(api):
    await make_competition(starts_in_minutes=-120)
    await db["attempts"].insert_one({
        "competitionId": "comp", "verdict": "judging",
        "receivedAt": datetime.now(timezone.utc) - timedelta(minutes=2),
    })
    assert (await api.get("/ranking/comp")).json()["competition"]["resultsPending"] is False


async def test_nobody_wins_without_points(api):
    await make_team("MINEAA")
    await make_competition(["MINEAA"], starts_in_minutes=-120)
    comp = (await api.get("/ranking/comp")).json()["competition"]
    assert (comp["status"], comp["podium"], comp["winner"]) == ("completed", [], None)


async def test_extending_removes_only_the_podium_given_by_time(api):
    for code in ("MINEAA", "RIVALB"):
        await make_team(code)
        await make_participation(code, 100)
    goal = {"teamCode": "RIVALB", "teamName": "Equipo rivalb", "finished_at": soon(minutes=-90)}
    await make_competition(["MINEAA", "RIVALB"], starts_in_minutes=-120, podium=[goal])
    assert len((await api.get("/ranking/comp")).json()["competition"]["podium"]) == 2

    # El panel reenvía el estado que tenía al abrirse.
    res = await api.patch(
        "/competition/comp", json={"status": "completed", "end_time": soon(hours=1)},
        headers=await make_user("root", admin=True),
    )
    assert res.status_code == 200
    comp = (await api.get("/ranking/comp")).json()["competition"]
    assert (comp["status"], comp["winner"], len(comp["podium"])) == ("active", None, 1)


async def test_editing_a_finished_competition_does_not_reopen_it(api):
    end = datetime.now(timezone.utc) + timedelta(hours=1)
    await make_competition(status="completed", end_time=end.isoformat(), completed_at=soon(minutes=-1))
    res = await api.patch(
        "/competition/comp", headers=await make_user("root", admin=True),
        json={"title": "Otra", "status": "completed", "end_time": end.replace(second=0, microsecond=0).isoformat()},
    )
    assert res.status_code == 200
    assert (await db["competition"].find_one({"id": "comp"}))["status"] == "completed"


async def test_closing_by_hand_crowns_the_leader(api):
    await make_team("MINEAA")
    await make_participation("MINEAA", 100)
    await make_competition(["MINEAA"])
    await api.patch("/competition/comp", json={"status": "completed"}, headers=await make_user("root", admin=True))
    comp = (await api.get("/ranking/comp")).json()["competition"]
    assert (comp["status"], comp["winnerName"]) == ("completed", "Equipo mineaa")


# ─── Casos de prueba propios ─────────────────────────────────────────────────

@pytest.mark.parametrize("change", ["delete", "patch"])
async def test_bank_changes_do_not_reach_competitions(api, change):
    root = await make_user("root", admin=True)
    problem = {**draft()["problems"][0], "id": "bank1"}
    assert (await api.post("/problems/create", json=problem, headers=root)).status_code == 200
    new = await api.post("/competition/create", json=draft(problems=[], problem_ids=["bank1"]), headers=root)
    old = await make_competition(problems=[{"id": "bank1", "title": "Suma"}])  # sin copia propia
    if change == "delete":
        await api.delete("/problems/bank1", headers=root)
    else:
        await api.patch("/problems/bank1", json={"testCases": [{"input": "9", "expected": "9"}]}, headers=root)
    for cid in (new.json()["id"], old):
        res = await api.get(f"/competition/{cid}/problems/bank1/testcases", headers=root)
        assert res.json()["cases"] == CASES


async def test_snapshot_never_overwrites():
    await make_competition(problems=[{"id": "p1"}, {"id": "p2"}])
    await db["testcases"].insert_many([{"problemId": p, "cases": CASES} for p in ("p1", "p2")])
    await db["competition_testcases"].insert_one({"competitionId": "comp", "problemId": "p1", "cases": []})
    assert (await snapshot_cases(), await snapshot_cases()) == (1, 0)
    assert (await db["competition_testcases"].find_one({"problemId": "p1"}))["cases"] == []


async def test_editing_keeps_existing_cases_and_rejects_empty_problems(api):
    root = await make_user("root", admin=True)
    cid = (await api.post("/competition/create", json=draft(), headers=root)).json()["id"]
    problem = {**draft()["problems"][0], "testCases": []}
    kept = await api.patch(f"/competition/{cid}", json={"problems": [problem]}, headers=root)
    empty = await api.patch(f"/competition/{cid}", json={"problems": [{**problem, "id": "nuevo", "title": "Resta"}]}, headers=root)
    assert (kept.status_code, empty.status_code) == (200, 400)
    assert "Resta" in empty.json()["detail"]


# ─── Validaciones ────────────────────────────────────────────────────────────

@pytest.mark.parametrize("path,json,words", [
    ("/competition/create", draft(problems=[{**draft()["problems"][0], "testCases": []}]), "casos de prueba en: Suma"),
    ("/competition/create", draft(scoring={"easy": 0, "medium": 1, "hard": 1}), "mayor que 0"),
    ("/competition/create", draft(maxTeamSize=11), "como máximo 10"),
    ("/competition/create", draft(freezeMinutes=120), "más corto"),
    ("/teams/create", {**NEW_TEAM, "maxMembers": 50}, "como máximo 10"),
    ("/teams/create", {**NEW_TEAM, "maxMembers": 0}, "al menos 1"),
    ("/maze/comp", {"nodes": [], "startNodeId": "A", "goalNodeId": "B",
                    "doors": [{"id": "d", "from_node": "A", "to_node": "B", "cost": -5}]}, "al menos 0"),
    ("/users/register", {"username": "x", "email": "x@x.co", "password": "123"}, "al menos 8 caracteres"),
    ("/users/register", {"username": "x", "email": "no", "password": "12345678"}, "correo no es válido"),
])
async def test_invalid_input_is_explained_in_spanish(api, path, json, words):
    is_admin = path != "/teams/create"  # los administradores no crean equipos
    res = await api.post(path, json=json, headers=await make_user("root", admin=is_admin))
    assert res.status_code in (400, 422)
    assert words in res.json()["detail"]


async def test_short_new_password_is_rejected(api):
    res = await api.put(
        "/users/change-password", json={"current_password": "x", "new_password": "1"}, headers=await make_user("ana")
    )
    assert res.status_code == 422 and "8 caracteres" in res.json()["detail"]


async def test_replacing_the_maze_never_strands_a_team(api):
    admin = await make_user("root", admin=True)
    maze = lambda *ids: {
        "nodes": [{"id": n, "label": n, "x": 0, "y": 0} for n in ids], "startNodeId": ids[0], "goalNodeId": ids[-1],
        "doors": [{"id": f"{a}{b}", "from_node": a, "to_node": b, "cost": 10} for a, b in zip(ids, ids[1:])],
    }
    progress = {"competitionId": "comp", "teamCode": "MINEAA", "currentNodeId": "B", "unlockedDoors": ["AB"], "spentPoints": 10}
    await db["maze_progress"].insert_many([dict(progress), {**progress, "competitionId": "otra"}])

    repriced = maze("A", "B", "C")
    repriced["doors"][0]["cost"] = 99
    assert (await api.post("/maze/comp", json=repriced, headers=admin)).status_code == 200
    assert await db["maze_progress"].count_documents({}) == 2

    assert (await api.post("/maze/comp", json=maze("X", "Y"), headers=admin)).status_code == 200
    assert [p["competitionId"] async for p in db["maze_progress"].find()] == ["otra"]
