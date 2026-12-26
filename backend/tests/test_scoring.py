"""Puntaje variable: la fórmula, qué penaliza y cómo se asignan las posiciones."""
import asyncio

import pytest

from app.database import db
from app.services.judge0 import JudgeUnavailable, Verdict
from app.services.participations import get_participation
from app.services.scoring import minimum_total, problem_points
from conftest import make_competition, make_team, make_user, score

POLICY = {"orderStep": 5, "orderFloor": 50, "failPenalty": None, "minShare": 30}
SCORING = {"easy": 100, "medium": 200, "hard": 300}
VARIABLE = {"scoring": SCORING, "scoringPolicy": POLICY}
BODY = {"source_code": "print(1)", "language_id": 71}
URL = "/competition/submission/comp/p1"


@pytest.mark.parametrize("difficulty,before,failures,points", [
    ("hard", 0, 0, 300), ("hard", 3, 0, 255), ("hard", 3, 2, 235), ("hard", 9, 5, 115),
    ("hard", 10, 0, 150), ("hard", 25, 0, 150), ("hard", 14, 10, 90), ("easy", 0, 2, 80),
])
def test_formula(difficulty, before, failures, points):
    assert problem_points(VARIABLE, difficulty, before, failures) == points


def test_rounding_is_exact_and_penalty_configurable():
    comp = {"scoring": {"easy": 10, "medium": 150, "hard": 50}, "scoringPolicy": {**POLICY, "failPenalty": 7}}
    assert problem_points(comp, "medium", 1, 0) == 143  # 142,5
    assert problem_points(comp, "medium", 0, 1) == 143


def test_without_policy_points_are_fixed():
    assert problem_points({"scoring": SCORING}, "hard", 20, 9) == 300


def test_minimum_total():
    problems = [{"difficulty": "easy"}, {"difficulty": "hard"}]
    assert minimum_total({**VARIABLE, "problems": problems}) == 120
    assert minimum_total({"scoring": SCORING, "problems": problems}) == 400


@pytest.mark.parametrize("kind,case,penalized", [
    ("wrong", 2, True), ("time_limit", 2, True), ("runtime", 3, True),
    ("wrong", 1, False), ("time_limit", 1, False), ("compile", 1, False), ("accepted", 0, False),
])
def test_what_penalizes(kind, case, penalized):
    assert Verdict(kind, "", case).penalized() is penalized


async def _team(code: str, name: str) -> dict:
    await make_team(code)
    return await make_user(name, code)


async def test_failures_lower_the_award_and_are_explained(api, judge):
    ana = await _team("MINEAA", "ana")
    await make_competition(["MINEAA"], scoringPolicy=POLICY)
    await db["testcases"].insert_one({"problemId": "p1", "cases": [{"input": "1", "expected": "1"}] * 2})
    for kind, case, note in [("wrong", 2, "resta 10 puntos"), ("wrong", 1, "no penaliza"), ("compile", 1, "no penaliza")]:
        judge(kind, case)
        res = await api.post(URL, json=BODY, headers=ana)
        assert res.status_code == 400 and note in res.json()["detail"]

    problem = (await api.get("/competition/private/comp", headers=ana)).json()["competition"]["problems"][0]
    assert problem["value"] == {
        "base": 100, "current": 90, "solvedBy": 0, "failures": 1, "failPenalty": 10, "solved": False,
    }
    judge("accepted")
    submission = (await api.post(URL, json=BODY, headers=ana)).json()["submission"]
    assert (submission["points"], submission["order"], submission["failures"], submission["base"]) == (90, 1, 1, 100)
    assert await score("MINEAA") == (90, 1)
    verdicts = [a["verdict"] async for a in db["attempts"].find().sort("receivedAt", 1)]
    assert verdicts == ["wrong", "wrong", "compile", "accepted"]


async def test_unsolved_problem_costs_nothing(api, judge):
    ana = await _team("MINEAA", "ana")
    await make_competition(["MINEAA"], scoringPolicy=POLICY)
    judge("wrong", 2)
    for _ in range(5):
        await api.post(URL, json=BODY, headers=ana)
    assert await score("MINEAA") == (0, 0)


async def test_judge_outage_is_a_service_error(api, judge):
    ana = await _team("MINEAA", "ana")
    await make_competition(["MINEAA"], scoringPolicy=POLICY)
    judge(JudgeUnavailable("caído"))
    res = await api.post(URL, json=BODY, headers=ana)
    assert res.status_code == 503 and "no cuenta" in res.json()["detail"]
    assert await db["attempts"].count_documents({"penalized": True}) == 0


async def test_simultaneous_solvers_get_distinct_positions(api, judge):
    codes = [f"TEAM{i}A" for i in range(6)]
    users = [await _team(code, f"u{i}") for i, code in enumerate(codes)]
    await make_competition(codes, scoringPolicy=POLICY)
    results = await asyncio.gather(*(api.post(URL, json=BODY, headers=u) for u in users))
    assert sorted(r.json()["submission"]["points"] for r in results) == [75, 80, 85, 90, 95, 100]
    assert sorted(r.json()["submission"]["order"] for r in results) == [1, 2, 3, 4, 5, 6]


async def test_points_do_not_change_when_others_solve(api, judge):
    ana, luis = await _team("MINEAA", "ana"), await _team("RIVALB", "luis")
    await make_competition(["MINEAA", "RIVALB"], scoringPolicy=POLICY)
    await api.post(URL, json=BODY, headers=ana)
    await api.post(URL, json=BODY, headers=luis)
    assert (await score("MINEAA"), await score("RIVALB")) == ((100, 1), (95, 1))


async def test_failures_still_being_judged_count(api, monkeypatch):
    """Mandar varias versiones a la vez no evita la penalización."""
    ana = await _team("MINEAA", "ana")
    await make_competition(["MINEAA"], scoringPolicy=POLICY)

    async def by_source(source_code, **_):
        if source_code == "mal":
            await asyncio.sleep(0.5)
            return Verdict("wrong", "Caso 2", 2)
        return Verdict("accepted")

    monkeypatch.setattr("app.routes.competition.judge_submission", by_source)
    slow = asyncio.create_task(api.post(URL, json={**BODY, "source_code": "mal"}, headers=ana))
    await asyncio.sleep(0.15)
    good = await api.post(URL, json=BODY, headers=ana)
    assert (await slow).status_code == 400
    assert good.json()["submission"]["points"] == 90


async def test_interrupted_award_is_completed_on_next_read(api):
    await make_team("MINEAA")
    await make_competition(["MINEAA"], scoringPolicy=POLICY)
    comp = await db["competition"].find_one({"id": "comp"})
    await db["solve_order"].insert_one({"competitionId": "comp", "problemId": "p1", "teams": ["OTRO", "MINEAA"]})
    await db["participations"].insert_one({
        "competitionId": "comp", "teamCode": "MINEAA", "points": 0,
        "submissions": [{"problem": "p1", "status": "AC", "time": 5, "member": "ana", "points": 0,
                         "failures": 1, "pending": True}],
    })
    docs = await asyncio.gather(*(get_participation(comp, "MINEAA") for _ in range(5)))
    assert {d["points"] for d in docs} == {85}
    assert "pending" not in docs[0]["submissions"][0]


async def test_policy_is_locked_once_somebody_scored(api, judge):
    ana = await _team("MINEAA", "ana")
    await make_competition(["MINEAA"], scoringPolicy=POLICY)
    root = await make_user("root", admin=True)
    same = {"scoringPolicy": POLICY}
    other = {"scoringPolicy": {**POLICY, "orderStep": 10}}
    assert (await api.patch("/competition/comp", json=other, headers=root)).status_code == 200
    await api.patch("/competition/comp", json=same, headers=root)
    await api.post(URL, json=BODY, headers=ana)
    assert (await api.patch("/competition/comp", json=same, headers=root)).status_code == 200
    assert (await api.patch("/competition/comp", json=other, headers=root)).status_code == 400


@pytest.mark.parametrize("cost,warns", [(30, False), (31, True)])
async def test_unreachable_maze_warns(api, cost, warns):
    await make_competition(scoringPolicy=POLICY)
    doors = [
        {"id": "caro", "from_node": "A", "to_node": "C", "cost": 500},
        {"id": "x", "from_node": "B", "to_node": "A", "cost": 10},
        {"id": "y", "from_node": "B", "to_node": "C", "cost": cost - 10},
    ]
    nodes = [{"id": n, "label": n, "x": 0, "y": 0} for n in "ABC"]
    res = await api.post(
        "/maze/comp", headers=await make_user("root", admin=True),
        json={"nodes": nodes, "doors": doors, "startNodeId": "A", "goalNodeId": "C"},
    )
    assert res.status_code == 200
    assert bool(res.json()["warning"]) is warns
