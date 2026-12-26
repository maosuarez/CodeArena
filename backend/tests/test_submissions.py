"""Un problema puntúa una sola vez por equipo, aunque los envíos sean simultáneos."""
import asyncio

import pytest

from app.database import db
from conftest import make_competition, make_team, make_user

BODY = {"source_code": "print(1)", "language_id": 71}
URL = "/competition/submission/comp/p1"


async def test_simultaneous_submissions_score_once(api, monkeypatch, published):
    await make_team("MINEAA", members=2)
    await make_competition(["MINEAA"])
    ana, luis = await make_user("ana", "MINEAA"), await make_user("luis", "MINEAA")

    # Ambos envíos pasan la comprobación previa antes de que el juez responda.
    both_judging = asyncio.Barrier(2)

    async def slow_judge(**_):
        await asyncio.wait_for(both_judging.wait(), 5)
        return True, ""

    monkeypatch.setattr("app.routes.competition.judge_submission", slow_judge)
    results = await asyncio.gather(
        api.post(URL, json=BODY, headers=ana), api.post(URL, json=BODY, headers=luis),
    )

    assert sorted(r.status_code for r in results) == [200, 400]
    team = await db["teams"].find_one({"code": "MINEAA"})
    assert team["points"] == 100
    assert len(team["submissions"]) == 1
    assert len(published) == 1


@pytest.mark.parametrize("passed,status,points", [(True, 200, 100), (False, 400, 0)])
async def test_single_submission(api, monkeypatch, passed, status, points):
    await make_team("MINEAA")
    await make_competition(["MINEAA"])

    async def judge(**_):
        return passed, "" if passed else "Caso 1"

    monkeypatch.setattr("app.routes.competition.judge_submission", judge)
    res = await api.post(URL, json=BODY, headers=await make_user("ana", "MINEAA"))
    assert res.status_code == status
    assert (await db["teams"].find_one({"code": "MINEAA"}))["points"] == points
