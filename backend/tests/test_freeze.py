"""Ranking congelado: qué se oculta, a quién, y cuándo se revela."""
import json
from datetime import datetime, timedelta, timezone

import pytest

from app.database import db
from app.services.public_view import public_team_id
from conftest import make_competition, make_participation, make_team, make_user

BODY = {"source_code": "print(1)", "language_id": 71}
TEAMS = ["MINEAA", "RIVALB", "TERCER"]
MAZE = {
    "competitionId": "comp", "nodes": [{"id": n, "label": n, "x": 0, "y": 0} for n in "ABC"],
    "startNodeId": "A", "goalNodeId": "C",
    "doors": [{"id": "ab", "from_node": "A", "to_node": "B", "cost": 10},
              {"id": "bc", "from_node": "B", "to_node": "C", "cost": 10}],
}


async def _frozen_competition(minutes_in: int = 40, freeze: int = 30) -> dict[str, dict]:
    """Dura 60 minutos. MINEAA tiene 50 puntos desde el minuto 1."""
    users = {}
    for i, code in enumerate(TEAMS):
        await make_team(code)
        users[code] = await make_user(f"u{i}", code)
    users["root"] = await make_user("root", admin=True)
    await make_participation("MINEAA", 50, problem="p0")
    await make_competition(TEAMS, starts_in_minutes=-minutes_in, freezeMinutes=freeze)
    await db["maze_configs"].insert_one(dict(MAZE))
    return users


async def _rows(api, path="/ranking/comp", **kw) -> dict:
    data = (await api.get(path, **kw)).json()
    return {r["name"]: r["points"] for r in data["ranking"]}


async def test_public_ranking_stops_but_own_points_do_not(api, judge, published):
    users = await _frozen_competition()
    res = await api.post("/competition/submission/comp/p1", json=BODY, headers=users["RIVALB"])
    assert res.status_code == 200

    data = (await api.get("/ranking/comp")).json()
    assert data["competition"]["frozen"] is True and data["competition"]["totalSolved"] == 1
    assert await _rows(api) == {"Equipo mineaa": 50, "Equipo rivalb": 0, "Equipo tercer": 0}
    assert (await _rows(api, "/ranking/comp/real", headers=users["root"]))["Equipo rivalb"] == 100
    assert (await api.get("/ranking/comp/real", headers=users["RIVALB"])).status_code == 403

    mine = (await api.get("/competition/private/comp", headers=users["RIVALB"])).json()
    assert (mine["team"]["team"]["points"], mine["team"]["team"]["ranking"]) == (100, None)
    # Un rival no puede deducir por el valor del problema que alguien lo resolvió.
    rival = (await api.get("/competition/private/comp", headers=users["MINEAA"])).json()
    assert rival["competition"]["problems"][0]["value"]["solvedBy"] == 0

    # En vivo solo se avisa al propio equipo, sin contenido.
    assert [topic for topic, _ in published] == [f"code-arena/team/{public_team_id('RIVALB')}"]
    assert json.loads(published[0][1]) == {"event": "refresh", "data": {"competitionId": "comp"}}


async def test_before_the_cutoff_everything_is_public(api, judge, published):
    users = await _frozen_competition(minutes_in=20)
    await api.post("/competition/submission/comp/p1", json=BODY, headers=users["RIVALB"])
    assert (await _rows(api))["Equipo rivalb"] == 100
    assert published[0][0] == "code-arena/ranking/comp"


async def test_rivals_stay_where_they_were_in_the_maze(api):
    users = await _frozen_competition()
    await make_participation("RIVALB", 100)
    before = (datetime.now(timezone.utc) - timedelta(minutes=30)).isoformat()
    await db["maze_progress"].insert_one({
        "competitionId": "comp", "teamCode": "RIVALB", "currentNodeId": "B", "unlockedDoors": ["ab"],
        "spentPoints": 10,
        "history": [{"door": "ab", "from": "A", "to": "B", "cost": 10, "opened": True, "at": before}],
    })
    assert (await api.post("/maze/comp/unlock", json={"door_id": "bc"}, headers=users["RIVALB"])).status_code == 200

    async def seen_by(who):
        state = (await api.get("/maze/comp/state", headers=users[who])).json()
        team = next(t for t in state["teams"] if t["teamId"] == public_team_id("RIVALB"))
        return team["currentNodeId"], team["unlockedDoors"], team["spentPoints"]

    assert await seen_by("MINEAA") == ("B", ["ab"], 10)
    assert await seen_by("RIVALB") == await seen_by("root") == ("C", ["ab", "bc"], 20)


async def _reach_goal(api, headers) -> dict:
    await api.post("/maze/comp/unlock", json={"door_id": "ab"}, headers=headers)
    return (await api.post("/maze/comp/unlock", json={"door_id": "bc"}, headers=headers)).json()


async def _give_points():
    await db["participations"].delete_many({})
    for code in TEAMS:
        await make_participation(code, 50, problem="p0")


async def test_full_podium_during_the_freeze_stays_secret_until_revealed(api, published):
    users = await _frozen_competition()
    await _give_points()
    snapshots = []
    paths = ["/ranking/comp", "/competition/comp", "/competition/all"]

    async def public() -> list:
        data = [(await api.get(p)).json() for p in paths]
        data[0]["competition"].pop("resTime")
        return data

    snapshots.append(await public())
    for code in TEAMS:
        arrival = await _reach_goal(api, users[code])
        assert (arrival["reachedGoal"], arrival["positionHidden"], arrival["position"], arrival["gameOver"]) == (
            True, True, None, False)
    snapshots.append(await public())
    assert snapshots[0] == snapshots[1]
    assert not [t for t, _ in published if "/ranking/" in t]
    early = await api.post("/competition/comp/reveal", headers=users["root"])
    assert early.status_code == 400

    # Llega la hora final: termina, pero sigue sin saberse quién ganó.
    start = datetime.now(timezone.utc) - timedelta(minutes=61)
    offset = timedelta(minutes=21)
    async for comp in db["competition"].find():
        moved = [{**p, "finished_at": (datetime.fromisoformat(p["finished_at"]) - offset).isoformat()} for p in comp["podium"]]
        await db["competition"].update_one({}, {"$set": {"date": start.isoformat(), "podium": moved}})
    ended = (await api.get("/ranking/comp")).json()["competition"]
    assert (ended["status"], ended["frozen"], ended["podium"], ended["winner"]) == ("completed", True, [], None)
    assert [json.loads(p)["event"] for t, p in published if "/ranking/" in t] == ["competition_ended"]
    assert "winner" in (await db["competition"].find_one({}))

    assert (await api.post("/competition/comp/reveal", headers=users["MINEAA"])).status_code == 403
    assert (await api.post("/competition/comp/reveal", headers=users["root"])).status_code == 200
    final = (await api.get("/ranking/comp")).json()["competition"]
    assert final["frozen"] is False
    assert [p["teamName"] for p in final["podium"]] == ["Equipo mineaa", "Equipo rivalb", "Equipo tercer"]
    assert json.loads(published[-1][1])["event"] == "results_revealed"


async def test_full_podium_before_the_freeze_ends_the_game(api, published):
    users = await _frozen_competition(minutes_in=10)
    await _give_points()
    positions = [(await _reach_goal(api, users[code])) for code in TEAMS]
    assert [p["position"] for p in positions] == [1, 2, 3]
    assert positions[-1]["gameOver"] is True
    comp = (await api.get("/ranking/comp")).json()["competition"]
    assert (comp["status"], comp["frozen"], comp["winnerName"]) == ("completed", False, "Equipo mineaa")
    assert json.loads(published[-1][1])["event"] == "game_over"


@pytest.mark.parametrize("duration,given,stored", [(120, None, 30), (120, 0, 0), (120, 45, 45), (30, None, 0)])
async def test_default_freeze_for_new_competitions(api, duration, given, stored):
    root = await make_user("root", admin=True)
    res = await api.post("/competition/create", headers=root, json={
        "title": "Copa", "description": "", "maxTeamSize": 3, "status": "active", "duration": duration, "rules": [],
        "date": datetime.now(timezone.utc).isoformat(), "scoring": {"easy": 1, "medium": 2, "hard": 3},
        "problems": [], "freezeMinutes": given,
    })
    assert (await db["competition"].find_one({"id": res.json()["id"]}))["freezeMinutes"] == stored


async def test_competitions_without_the_setting_never_freeze(api):
    await make_competition(starts_in_minutes=-59)
    assert (await api.get("/ranking/comp")).json()["competition"]["frozen"] is False
