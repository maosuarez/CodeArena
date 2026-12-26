"""Casos visibles: quién los ve, probar sin costo y qué penaliza al enviar."""
import pytest

from app.database import db
from app.services.judge0 import JudgeUnavailable, Verdict
from app.services.testcases import split_cases
from conftest import make_competition, make_team, make_user

URL = "/competition/comp/problems/p1"
CODE = {"source_code": "print(1)", "language_id": 71}
CASES = [
    {"input": "oculto-1", "expected": "1"},
    {"input": "visible-2", "expected": "2", "sample": True},
    {"input": "oculto-3", "expected": "3"},
    {"input": "visible-4", "expected": "4", "sample": True},
]


async def _setup(**extra) -> dict:
    await make_team("MINEAA")
    await make_competition(["MINEAA"], **extra)
    await db["competition_testcases"].insert_one({"competitionId": "comp", "problemId": "p1", "cases": CASES})
    return await make_user("ana", "MINEAA")


def test_split():
    inputs = lambda cs: [c["input"] for c in cs]
    samples, hidden = split_cases(CASES)
    assert (inputs(samples), inputs(hidden)) == (["visible-2", "visible-4"], ["oculto-1", "oculto-3"])
    plain = [{"input": str(i)} for i in range(5)]
    assert inputs(split_cases(plain)[0]) == ["0"]
    samples, hidden = split_cases([{**c, "sample": True} for c in plain])
    assert (len(samples), len(hidden)) == (3, 2)
    assert split_cases([]) == ([], [])


async def test_players_only_see_the_samples(api):
    ana = await _setup()
    res = await api.get(f"{URL}/samples", headers=ana)
    assert [c["input"] for c in res.json()["samples"]] == ["visible-2", "visible-4"]
    assert res.json()["hidden"] == 2 and "oculto" not in res.text


@pytest.mark.parametrize("starts,team,code", [(-10, "OTHERS", 403), (-10, "", 403), (30, "MINEAA", 403)])
async def test_samples_follow_the_statement_rules(api, starts, team, code):
    await _setup(starts_in_minutes=starts)
    user = await make_user("luis", team)
    assert (await api.get(f"{URL}/samples", headers=user)).status_code == code
    assert (await api.post(f"{URL}/run", json=CODE, headers=user)).status_code == code
    assert (await api.get(f"{URL}/samples")).status_code in (401, 403)


async def test_running_costs_nothing(api, monkeypatch):
    ana = await _setup()
    seen = []

    async def fake(_source, _language, samples, *_):
        seen.extend(c["input"] for c in samples)
        return [(Verdict("accepted"), "2\n"), (Verdict("wrong", "Caso 2", 2), "9\n")]

    monkeypatch.setattr("app.routes.competition.run_samples", fake)
    res = await api.post(f"{URL}/run", json=CODE, headers=ana)
    assert [(r["passed"], r["output"]) for r in res.json()["results"]] == [(True, "2\n"), (False, "9\n")]
    assert seen == ["visible-2", "visible-4"]
    assert await db["attempts"].count_documents({}) == 0
    assert await db["participations"].count_documents({"points": {"$gt": 0}}) == 0

    assert (await api.post(f"{URL}/run", json={**CODE, "language_id": 54}, headers=ana)).status_code == 400
    assert (await api.post(f"{URL}/run", json={**CODE, "source_code": " "}, headers=ana)).status_code == 400

    async def down(*_):
        raise JudgeUnavailable("caído")

    monkeypatch.setattr("app.routes.competition.run_samples", down)
    assert (await api.post(f"{URL}/run", json=CODE, headers=ana)).status_code == 503


async def test_submitting_uses_every_case_and_samples_do_not_penalize(api, monkeypatch):
    ana = await _setup(scoringPolicy={"orderStep": 5, "orderFloor": 50, "failPenalty": 10, "minShare": 30})
    order = []

    async def fail_at(number, **kwargs):
        order[:] = [c["input"] for c in kwargs["test_cases"]]
        return Verdict("wrong", f"Caso {number}: respuesta incorrecta.", number)

    for number, note in [(2, "no penaliza"), (3, "resta 10 puntos")]:
        monkeypatch.setattr("app.routes.competition.judge_submission", lambda n=number, **kw: fail_at(n, **kw))
        res = await api.post("/competition/submission/comp/p1", json=CODE, headers=ana)
        assert res.status_code == 400 and note in res.json()["detail"]
        assert "oculto" not in res.text
    assert order == ["visible-2", "visible-4", "oculto-1", "oculto-3"]
    assert await db["attempts"].count_documents({"penalized": True}) == 1


async def test_the_mark_survives_saving(api):
    await _setup()
    admin = await make_user("root", admin=True)
    assert (await api.put(f"{URL}/testcases", json={"cases": CASES}, headers=admin)).status_code == 200
    saved = (await api.get(f"{URL}/testcases", headers=admin)).json()["cases"]
    assert [c["sample"] for c in saved] == [False, True, False, True]
