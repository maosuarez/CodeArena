"""El marcador pertenece a la competencia: nada pasa de un evento a otro."""
import pytest
from pymongo.errors import DuplicateKeyError

from app.database import db
from conftest import make_competition, make_participation, make_team, make_user, score
from scripts.migrate_participations import migrate

BODY = {"source_code": "print(1)", "language_id": 71}
MAZE = {
    "nodes": [], "startNodeId": "A", "goalNodeId": "B",
    "doors": [{"id": "d", "from_node": "A", "to_node": "B", "cost": 100}],
}


async def _scored_in_a():
    """MINEAA ganó 100 puntos en A y también está inscrito en B, con el mismo problema."""
    await make_team("MINEAA")
    for cid in ("a", "b"):
        await make_competition(["MINEAA"], id=cid)
    await make_participation("MINEAA", 100, competition="a")
    return await make_user("ana", "MINEAA")


async def test_participation_is_unique():
    await make_participation("MINEAA")
    with pytest.raises(DuplicateKeyError):
        await make_participation("MINEAA")


async def test_second_competition_starts_at_zero(api):
    ana = await _scored_in_a()
    for cid, points in (("a", 100), ("b", 0)):
        row = (await api.get(f"/ranking/{cid}")).json()["ranking"][0]
        assert (row["points"], row["solves"]) == (points, points // 100)
        team = (await api.get(f"/competition/private/{cid}", headers=ana)).json()["team"]["team"]
        assert (team["points"], len(team["submissions"])) == (points, points // 100)


async def test_same_problem_scores_once_in_each_competition(api, judge):
    ana = await _scored_in_a()
    first = await api.post("/competition/submission/b/p1", json=BODY, headers=ana)
    again = await api.post("/competition/submission/b/p1", json=BODY, headers=ana)
    assert (first.status_code, again.status_code) == (200, 400)
    assert await score("MINEAA", "a") == await score("MINEAA", "b") == (100, 1)


async def test_maze_only_spends_points_from_its_competition(api):
    ana = await _scored_in_a()
    for cid in ("a", "b"):
        await db["maze_configs"].insert_one({"competitionId": cid, **MAZE})
    in_b = await api.post("/maze/b/unlock", json={"door_id": "d"}, headers=ana)
    assert in_b.status_code == 400 and "insuficientes" in in_b.json()["detail"]
    teams = (await api.get("/maze/b/state", headers=ana)).json()["teams"]
    assert teams[0]["availablePoints"] == 0
    in_a = await api.post("/maze/a/unlock", json={"door_id": "d"}, headers=ana)
    assert in_a.status_code == 200 and in_a.json()["availablePoints"] == 0


async def test_time_podium_uses_points_of_that_competition(api):
    await make_team("MINEAA")
    await make_team("RIVALB")
    await make_competition(["MINEAA", "RIVALB"], id="b", starts_in_minutes=-120)
    await make_participation("MINEAA", 900, competition="a")
    await make_participation("MINEAA", 100, competition="b")
    await make_participation("RIVALB", 200, competition="b")
    res = (await api.get("/ranking/b")).json()["competition"]
    assert res["status"] == "completed"
    assert [p["teamName"] for p in res["podium"]] == ["Equipo rivalb", "Equipo mineaa"]


async def test_admin_sees_total_points(api):
    await _scored_in_a()
    await make_participation("MINEAA", 50, competition="b")
    root = await make_user("root", admin=True)
    teams = (await api.get("/users/admin/stats", headers=root)).json()["teams"]
    assert teams[0]["points"] == 150


@pytest.mark.parametrize("path", ["/teams/delete", "/teams/disband"])
async def test_removing_team_removes_its_scores(api, path):
    ana = await _scored_in_a()
    await db["competition"].update_many({}, {"$set": {"status": "completed"}})
    await db["teams"].update_one({"code": "MINEAA"}, {"$set": {"creatorUsername": "ana"}})
    assert (await api.delete(path, headers=ana)).status_code == 200
    assert await db["participations"].count_documents({}) == 0


def _legacy(problem: str, points: int = 100) -> dict:
    return {"problem": problem, "status": "AC", "time": 5, "member": "ana", "points": points}


async def test_migration_assigns_clear_cases_and_reports_the_rest():
    await make_team("MINEAA", points=350, submissions=[_legacy("solo"), _legacy("both", 200), _legacy("lost", 50)])
    await make_competition(["MINEAA"], id="a", problems=[{"id": "solo"}, {"id": "both"}])
    await make_competition(["MINEAA"], id="b", problems=[{"id": "both"}])
    await make_competition([], id="c", problems=[{"id": "lost"}])
    await db["maze_progress"].insert_one({"competitionId": "a", "teamCode": "MINEAA", "spentPoints": 300})

    dry = await migrate()
    assert dry["unresolved"] == [("MINEAA", "both", ["a", "b"]), ("MINEAA", "lost", [])]
    assert dry["overspent"] == [("a", "MINEAA", 300, 100)]
    assert await db["participations"].count_documents({}) == 0

    assert (await migrate(apply=True))["written"] == 1
    assert (await migrate(apply=True, assign={("MINEAA", "both"): "b"}))["written"] == 1
    assert (await migrate(apply=True, assign={("MINEAA", "both"): "b"}))["written"] == 0
    assert (await score("MINEAA", "a"), await score("MINEAA", "b")) == ((100, 1), (200, 1))
    assert (await db["teams"].find_one({"code": "MINEAA"}))["points"] == 350


async def test_migration_rejects_unknown_competition():
    with pytest.raises(ValueError):
        await migrate(assign={("MINEAA", "p1"): "nope"})


async def test_participants_are_counted_when_it_closes_and_stay_fixed(api):
    ana = await make_user("ana", "MINEAA")
    await make_user("luis", "MINEAA")
    await make_user("root", "MINEAA", admin=True)
    await make_user("fuera", "OTHERR")
    await make_team("MINEAA")
    await make_competition(["MINEAA"], id="a", starts_in_minutes=-200)

    async def listed():
        return next(c for c in (await api.get("/competition/all")).json()["list"] if c["id"] == "a")

    assert (await listed())["participants"] == 2
    await db["users"].update_one({"username": "luis"}, {"$set": {"teamCode": ""}})
    assert (await listed())["participants"] == 2
