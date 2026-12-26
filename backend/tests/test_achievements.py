"""Los logros salen de hechos y no cambian entre consultas."""
from app.database import db
from conftest import make_competition, make_team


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
