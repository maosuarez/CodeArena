"""`currentMembers` debe seguir a los miembros reales al cambiar de equipo."""
import asyncio

from app.database import db
from conftest import make_competition, make_team, make_user


async def seats(code: str) -> int | None:
    team = await db["teams"].find_one({"code": code})
    return team["currentMembers"] if team else None


async def join(api, code, headers):
    return await api.post("/teams/join", json={"teamCode": code}, headers=headers)


async def test_joining_another_team_releases_previous_seat(api):
    await make_team("OLDAAA", members=2)
    await make_team("NEWBBB", members=1)
    ana = await make_user("ana", "OLDAAA")
    assert (await join(api, "NEWBBB", ana)).status_code == 200
    assert (await seats("OLDAAA"), await seats("NEWBBB")) == (1, 2)


async def test_last_member_leaving_removes_team_and_its_registrations(api):
    await make_team("OLDAAA", members=1)
    await make_team("NEWBBB", members=1)
    await make_competition(["OLDAAA", "NEWBBB"], starts_in_minutes=60)
    ana = await make_user("ana", "OLDAAA")
    assert (await join(api, "NEWBBB", ana)).status_code == 200
    assert await seats("OLDAAA") is None
    assert (await db["competition"].find_one({"id": "comp"}))["teams"] == ["NEWBBB"]


async def test_failed_joins_change_nothing(api):
    await make_team("OLDAAA", members=2)
    await make_team("FULLCC", members=3, max_members=3)
    ana = await make_user("ana", "OLDAAA")
    assert (await join(api, "FULLCC", ana)).status_code == 400
    assert (await join(api, "OLDAAA", ana)).status_code == 400
    assert (await join(api, "NOPEDD", ana)).status_code == 404
    assert (await seats("OLDAAA"), await seats("FULLCC")) == (2, 3)
    assert (await db["users"].find_one({"username": "ana"}))["teamCode"] == "OLDAAA"


async def test_repeated_simultaneous_joins_take_one_seat(api):
    await make_team("OLDAAA", members=3, max_members=5)
    await make_team("NEWBBB", members=1, max_members=10)
    ana = await make_user("ana", "OLDAAA")
    await asyncio.gather(*(join(api, "NEWBBB", ana) for _ in range(5)))
    assert (await seats("OLDAAA"), await seats("NEWBBB")) == (2, 2)


async def test_simultaneous_joins_do_not_exceed_capacity(api):
    await make_team("NEWBBB", members=1, max_members=3)
    users = [await make_user(f"u{i}") for i in range(5)]
    results = await asyncio.gather(*(join(api, "NEWBBB", u) for u in users))
    assert sorted(r.status_code for r in results) == [200, 200, 400, 400, 400]
    assert await seats("NEWBBB") == 3


async def test_creating_and_leaving_release_seats(api):
    await make_team("OLDAAA", members=3)
    ana, luis = await make_user("ana", "OLDAAA"), await make_user("luis", "OLDAAA")
    created = await api.post(
        "/teams/create", headers=ana,
        json={"teamName": "Nuevo", "maxMembers": 2, "avatar": "", "color": "#fff"},
    )
    assert created.status_code == 200
    assert await seats("OLDAAA") == 2
    assert (await api.delete("/teams/delete", headers=luis)).status_code == 200
    assert await seats("OLDAAA") == 1
