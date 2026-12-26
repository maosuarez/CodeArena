"""Enunciados y códigos de equipo: qué ve quien no debería verlos."""
import json

import pytest

from app.database import db
from app.services.public_view import public_team_id
from conftest import make_competition, make_team, make_user

SECRETS = ("ENUNCIADO-SECRETO", "SENUELO-SECRETO")


@pytest.mark.parametrize("starts_in", [60, -10])
@pytest.mark.parametrize("path", ["/competition/all", "/competition/comp"])
async def test_public_endpoints_never_return_statements(api, path, starts_in):
    await make_competition(starts_in_minutes=starts_in)
    res = await api.get(path)
    assert res.status_code == 200
    assert "Suma" in res.text
    assert not any(s in res.text for s in SECRETS)


@pytest.mark.parametrize("starts_in,extra,visible", [
    (60, {}, False),
    (-10, {"status": "inactive"}, False),
    (-10, {}, True),
])
async def test_private_endpoint_returns_statements_only_once_started(api, starts_in, extra, visible):
    await make_competition(starts_in_minutes=starts_in, **extra)
    res = await api.get("/competition/private/comp", headers=await make_user("ana"))
    assert res.status_code == 200
    assert [s in res.text for s in SECRETS] == [visible, visible]


async def _competition_with_podium():
    await make_team("MINEAA", points=100)
    await make_team("RIVALB", points=200)
    podium = [{"teamCode": "RIVALB", "teamName": "Equipo rivalb", "finished_at": "x"}]
    await make_competition(
        ["MINEAA", "RIVALB"], status="completed", podium=podium,
        winner="RIVALB", winnerName="Equipo rivalb",
    )
    await db["maze_configs"].insert_one({
        "competitionId": "comp", "nodes": [], "doors": [],
        "startNodeId": "A", "goalNodeId": "B", "fogOfWar": True,
    })


@pytest.mark.parametrize("path", [
    "/competition/all", "/competition/comp", "/competition/private/comp",
    "/ranking/comp", "/maze/comp/state",
])
async def test_rival_team_code_is_never_returned(api, path):
    await _competition_with_podium()
    res = await api.get(path, headers=await make_user("ana", "MINEAA"))
    assert res.status_code == 200
    assert "RIVALB" not in res.text
    # El laberinto no muestra podio, pero sí a cada equipo por su id público.
    assert public_team_id("RIVALB") in res.text


async def test_member_can_recognise_own_team(api):
    await _competition_with_podium()
    ana = await make_user("ana", "MINEAA")
    team_id = (await api.get("/teams/team/MINEAA", headers=ana)).json()["teamId"]
    private = (await api.get("/competition/private/comp", headers=ana)).json()
    maze = (await api.get("/maze/comp/state", headers=ana)).json()
    assert private["team"]["team"]["code"] == "MINEAA"
    assert private["team"]["team"]["teamId"] == team_id
    assert team_id in private["competition"]["teams"]
    assert team_id in [t["teamId"] for t in maze["teams"]]


async def test_mqtt_messages_and_topics_hide_team_codes(api, published):
    await make_team("MINEAA")
    await make_competition()
    ana = await make_user("ana", "MINEAA")
    joined = await api.post(
        "/competition/join", json={"teamCode": "MINEAA", "competitionId": "comp"}, headers=ana,
    )
    assert joined.status_code == 200
    assert (await api.post("/competition/comp/cheer", json={"message": "va"}, headers=ana)).status_code == 200

    team_id = public_team_id("MINEAA")
    assert [topic for topic, _ in published] == [f"code-arena/team/{team_id}", "code-arena/ranking/comp"]
    for topic, payload in published:
        assert "MINEAA" not in topic + payload
        assert json.loads(payload)["data"]["teamId"] == team_id
