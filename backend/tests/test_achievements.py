"""Datos del ranking que salen de hechos: logros y tiempo de solución."""
from datetime import datetime, timedelta, timezone

from app.database import db
from conftest import make_competition, make_team, make_user


def _sub(problem, order, failures, time):
    return {"problem": problem, "status": "AC", "time": time, "member": "x", "points": 100, "order": order, "failures": failures}


async def test_achievements_are_true_and_stable(api):
    data = {"MINEAA": [_sub("p1", 1, 0, 10), _sub("p2", 2, 0, 20)], "RIVALB": [_sub("p2", 1, 3, 15)], "TERCER": []}
    for code, subs in data.items():
        await make_team(code)
        await db["participations"].insert_one({
            "competitionId": "comp", "teamCode": code, "points": 100 * len(subs), "submissions": subs,
        })
    await make_competition(list(data))
    first, second = [(await api.get("/ranking/comp")).json()["ranking"] for _ in range(2)]
    assert first == second
    assert {r["name"]: r["achievements"] for r in first} == {
        "Equipo mineaa": ["🚀-primero-en-resolver", "🎯-sin-fallos", "🔥-más-resueltos"],
        "Equipo rivalb": ["🚀-primero-en-resolver"],
        "Equipo tercer": [],
    }
    assert [r["isLastSolver"] for r in first] == [True, False, False]


# ─── Tiempo desde que se abrió el problema ───────────────────────────────────

async def _opened(username: str, minutes_ago: float) -> None:
    await db["problem_opens"].insert_one({
        "_id": {"competitionId": "comp", "problemId": "p1", "username": username}, "competitionId": "comp",
        "openedAt": datetime.now(timezone.utc) - timedelta(minutes=minutes_ago),
    })


async def _solve(api, headers) -> str | None:
    res = await api.post("/competition/submission/comp/p1", json={"source_code": "x", "language_id": 71}, headers=headers)
    assert res.status_code == 200, res.text
    return (await api.get("/ranking/comp")).json()["ranking"][0]["lastSolveTime"]


async def test_solve_time_counts_from_the_first_open_of_who_solved_it(api, judge):
    await make_team("AAAAAA", members=2)
    await make_competition(["AAAAAA"])
    ana = await make_user("ana", "AAAAAA")
    await _opened("beto", 9)
    await _opened("ana", 4)
    assert (await api.post("/competition/comp/problems/p1/open", headers=ana)).status_code == 204  # reabrir no reinicia
    assert (await _solve(api, ana)).startswith("0:04:")


async def test_unmeasured_solve_shows_no_time(api, judge):
    await make_team("AAAAAA")
    await make_competition(["AAAAAA"])
    assert await _solve(api, await make_user("ana", "AAAAAA")) is None


async def test_open_is_recorded_only_while_playing(api):
    await make_team("AAAAAA")
    await make_competition(["AAAAAA"], starts_in_minutes=30)
    opened = lambda who: api.post("/competition/comp/problems/p1/open", headers=who)
    ana = await make_user("ana", "AAAAAA")
    assert (await opened(await make_user("sola"))).status_code == 403
    assert (await opened(ana)).status_code == 204
    assert await db["problem_opens"].count_documents({}) == 0
    await db["competition"].update_one({"id": "comp"}, {"$set": {"date": datetime.now(timezone.utc).isoformat()}})
    assert (await opened(ana)).status_code == 204
    assert await db["problem_opens"].count_documents({}) == 1
