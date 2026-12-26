"""Datos con los que se presenta el podio."""
from datetime import datetime, timedelta, timezone

from app.database import db
from conftest import make_competition, make_participation, make_team, make_user

CODES = ["METAAA", "PUNTOS", "CUARTO", "QUINTO"]


async def _finished(**extra):
    """METAAA llegó a la meta con pocos puntos; el resto quedó por puntos al acabar el tiempo."""
    for i, code in enumerate(CODES):
        await make_team(code, avatar="🚀" if code == "METAAA" else "", color="blue")
        await make_participation(code, [100, 700, 500, 300][i])
    arrival = (datetime.now(timezone.utc) - timedelta(minutes=90)).isoformat()
    await make_competition(CODES, starts_in_minutes=-120, **{
        "podium": [{"teamCode": "METAAA", "teamName": "Equipo metaaa", "finished_at": arrival}], **extra})


async def test_each_place_says_how_it_was_won(api):
    await _finished()
    await api.get("/ranking/comp")  # cierra la competencia
    shown = [(await api.get("/ranking/comp")).json()["competition"]["podium"],
             (await api.get("/competition/private/comp", headers=await make_user("ana", "QUINTO"))).json()["competition"]["podium"]]
    assert shown[0] == shown[1]
    assert [(p["teamName"], p["points"], p["byMaze"]) for p in shown[0]] == [
        ("Equipo metaaa", 100, True), ("Equipo puntos", 700, False), ("Equipo cuarto", 500, False)]
    assert (shown[0][0]["avatar"], shown[0][0]["color"]) == ("🚀", "blue")


async def test_final_place_counts_the_podium_first(api):
    await _finished()
    places = {}
    for i, code in enumerate(CODES):
        mine = (await api.get("/competition/private/comp", headers=await make_user(f"u{i}", code))).json()
        places[code] = mine["team"]["team"]["finalPlace"]
    assert places == {"METAAA": 1, "PUNTOS": 2, "CUARTO": 3, "QUINTO": 4}


async def test_deleted_team_keeps_its_place(api):
    await _finished()
    await api.get("/ranking/comp")
    await db["teams"].delete_one({"code": "METAAA"})
    first = (await api.get("/ranking/comp")).json()["competition"]["podium"][0]
    assert (first["teamName"], first["avatar"], first["points"]) == ("Equipo metaaa", "", 100)


async def test_frozen_result_hides_points_and_place(api):
    """Un equipo llegó antes del corte: se ve su puesto, con los puntos que tenía entonces."""
    await _finished(freezeMinutes=30)
    await db["participations"].update_one({"teamCode": "METAAA"}, {
        "$inc": {"points": 200},
        "$push": {"submissions": {"problem": "p2", "status": "AC", "time": 50 * 60, "member": "x", "points": 200}}})
    ana = await make_user("ana", "PUNTOS")
    for _ in range(2):  # al cerrar y después
        ranking = (await api.get("/ranking/comp")).json()["competition"]
        mine = (await api.get("/competition/private/comp", headers=ana)).json()
        assert ranking["frozen"] is True
        for podium in (ranking["podium"], mine["competition"]["podium"]):
            assert [(p["teamName"], p["points"]) for p in podium] == [("Equipo metaaa", 100)]
        assert mine["team"]["team"]["finalPlace"] is None
    await api.post("/competition/comp/reveal", headers=await make_user("root", admin=True))
    podium = (await api.get("/ranking/comp")).json()["competition"]["podium"]
    assert [(p["points"], p["byMaze"]) for p in podium] == [(300, True), (700, False), (500, False)]
