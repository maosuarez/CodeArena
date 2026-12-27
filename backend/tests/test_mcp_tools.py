"""Administración por agentes: borradores, verificación, confirmaciones y datos protegidos."""
import asyncio
import base64
import io
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from PIL import Image

from app.database import db
from app.mcp import tools
from app.services import solutions
from app.services.judge0 import JudgeUnavailable, Verdict
from app.services.maze_generator import generate_maze
from app.services.maze_routes import cheapest_path, cheapest_route
from conftest import make_competition, make_participation, make_team, make_user
from mcp_client import Agent, connect

CASES = [{"input": "1 2", "expected": "3", "sample": True}, {"input": "5 5", "expected": "10"}]
PROBLEM = {"title": "Suma", "difficulty": "easy", "statement": "Suma dos números.", "test_cases": CASES,
           "solution": {"code": "CODIGO-SECRETO", "language_id": 71}}
START = (datetime.now(timezone.utc) + timedelta(days=30)).strftime("%Y-%m-%d 09:00")


@pytest.fixture
async def admin():
    return await make_user("jefe", admin=True)


@pytest.fixture
async def agent(api, admin):
    return Agent(api, (await connect(api, admin))["access_token"])


@pytest.fixture
def judge_cases(monkeypatch):
    """Juez simulado por caso: `outputs` da la salida real de cada entrada."""
    state = {"outputs": {"1 2": "3", "5 5": "10"}, "error": None, "calls": []}

    async def fake(_code, _lang, batch, _time, _memory, concurrency):
        state["calls"].append((len(batch), concurrency))
        if state["error"]:
            raise JudgeUnavailable("caído")
        outs = [state["outputs"].get(c["input"], c["expected"]) for c in batch]
        return [(Verdict("accepted" if o == c["expected"] else "wrong"), o) for o, c in zip(outs, batch)]
    monkeypatch.setattr(solutions, "run_samples", fake)
    return state


async def make_draft(agent, problems: int = 1, **extra) -> str:
    draft = await agent.call("save_draft", title="Copa IA", description="Prueba", start=START, **extra)
    for n in range(problems):
        await agent.call("save_problem", tournament_id=draft["id"], **{**PROBLEM, "title": f"Suma {n}"})
    return draft["id"]


async def publish(agent, draft_id: str) -> dict:
    return await agent.confirm(await agent.call("prepare_action", action="publish", target_id=draft_id))


async def ids(agent, tournament_id: str) -> list[str]:
    return [p["id"] for p in (await agent.call("get_tournament", tournament_id=tournament_id))["problems"]]


# ─── Borradores ───────────────────────────────────────────────────────────────

async def test_draft_reports_what_is_missing_and_stays_private(api, agent):
    draft = await agent.call("save_draft", title="TITULO-PRIVADO")
    assert {"descripción", "fecha de inicio", "al menos un problema"} <= set(draft["missing_to_publish"])
    await agent.call("save_problem", tournament_id=draft["id"], **PROBLEM)
    player = await make_user("ana")
    for url in ("/competition/all", f"/competition/{draft['id']}", f"/competition/private/{draft['id']}",
                f"/ranking/{draft['id']}", f"/maze/{draft['id']}/state", f"/competition/{draft['id']}/problems/x/samples"):
        assert "PRIVADO" not in (await api.get(url, headers=player)).text
    assert [d["title"] for d in (await agent.call("list_tournaments"))["drafts"]] == ["TITULO-PRIVADO"]


async def test_dates_are_bogota_unless_told_otherwise(agent):
    draft = await agent.call("save_draft", title="A", start="2030-03-05 09:00", duration_minutes=90)
    assert draft["start"] == "2030-03-05 09:00 (hora de Bogotá)" and draft["end"].startswith("2030-03-05 10:30")
    stored = await db["competition_drafts"].find_one({})
    assert stored["start_time"].startswith("2030-03-05T14:00:00")
    moved = await agent.call("save_draft", tournament_id=draft["id"], start="2030-03-05T09:00:00Z")
    assert moved["start"].startswith("2030-03-05 04:00")
    assert "no es válida" in await agent.fails("save_draft", tournament_id=draft["id"], start="mañana")


async def test_invalid_data_changes_nothing(agent):
    draft_id = await make_draft(agent)
    before = await db["competition_drafts"].find_one({})
    message = await agent.fails("save_draft", tournament_id=draft_id, points={"easy": 0, "medium": 10, "hard": 20})
    assert "puntaje fácil" in message and "mayor que 0" in message
    assert "easy" in await agent.fails("save_problem", tournament_id=draft_id, title="x", statement="y", difficulty="imposible")
    assert "congelamiento" in await agent.fails("save_draft", tournament_id=draft_id, freeze_minutes=500)
    assert "obligatorio" in await agent.fails("save_problem", tournament_id=draft_id, title="Sin enunciado")
    assert await db["competition_drafts"].find_one({}) == before


async def test_editing_one_problem_leaves_the_rest(agent):
    draft_id = await make_draft(agent, problems=3)
    before = (await db["competition_drafts"].find_one({}))["problems"]
    await agent.call("save_problem", tournament_id=draft_id, problem_id=before[1]["id"], difficulty="hard")
    after = (await db["competition_drafts"].find_one({}))["problems"]
    assert after == [before[0], {**before[1], "difficulty": "hard"}, before[2]]

    order = [before[2]["id"], before[0]["id"], before[1]["id"]]
    await agent.call("reorder_problems", tournament_id=draft_id, problem_ids=order)
    assert await ids(agent, draft_id) == order
    await agent.call("remove_problem", tournament_id=draft_id, problem_id=order[0])
    assert await ids(agent, draft_id) == order[1:]
    assert await db["reference_solutions"].count_documents({}) == 2


async def test_summary_counts_and_scores(agent):
    draft_id = await make_draft(agent, points={"easy": 100, "medium": 200, "hard": 300})
    await agent.call("save_problem", tournament_id=draft_id, **{**PROBLEM, "difficulty": "hard"})
    s = await agent.call("get_tournament", tournament_id=draft_id)
    assert (s["total_problems"], s["total_points"]) == (2, 400)
    assert s["problems_by_difficulty"] == {"easy": 1, "medium": 0, "hard": 1}


# ─── Publicar ─────────────────────────────────────────────────────────────────

async def test_publish(api, agent, admin):
    draft_id = await make_draft(agent, problems=2)
    await agent.call("generate_maze", tournament_id=draft_id, size="short")
    pending = await agent.call("prepare_action", action="publish", target_id=draft_id)
    assert "sin verificar" in pending["effect"]["warnings"][0]
    assert await db["competition"].count_documents({}) == 0
    await agent.confirm(pending)
    assert await db["competition_drafts"].count_documents({}) == 0
    comp = (await api.get(f"/competition/{draft_id}")).json()["competition"]
    assert comp["status"] == "upcoming" and len(comp["problems"]) == 2
    assert await db["competition_testcases"].count_documents({"competitionId": draft_id}) == 2
    assert await db["maze_configs"].count_documents({"competitionId": draft_id}) == 1
    assert (await agent.call("get_problem", tournament_id=draft_id, problem_id=comp["problems"][0]["id"]))["solution"]


async def test_incomplete_draft_cannot_be_published(agent):
    draft = await agent.call("save_draft", title="A")
    assert "Falta para publicar" in await agent.fails("prepare_action", action="publish", target_id=draft["id"])
    past = await agent.call("save_draft", title="B", start="2020-01-01 09:00")
    assert any("ya pasó" in m for m in past["missing_to_publish"])


async def test_simultaneous_confirmations_publish_once(agent):
    draft_id = await make_draft(agent)
    first = await agent.call("prepare_action", action="publish", target_id=draft_id)
    second = await agent.call("prepare_action", action="publish", target_id=draft_id)
    results = await asyncio.gather(*(agent.raw("confirm_action", **p["confirm_with"]) for p in (first, first, second)))
    assert sum(not r.get("isError") for r in results) == 1
    assert await db["competition"].count_documents({}) == 1


async def test_failed_publish_can_be_retried(agent, monkeypatch):
    draft_id = await make_draft(agent)
    real = tools.actions.store_competition

    async def broken(*args):
        await real(*args)
        raise RuntimeError("se cayó justo después de crear")
    monkeypatch.setattr(tools.actions, "store_competition", broken)
    pending = await agent.call("prepare_action", action="publish", target_id=draft_id)
    assert "problema interno" in await agent.fails("confirm_action", **pending["confirm_with"])
    monkeypatch.setattr(tools.actions, "store_competition", real)
    await publish(agent, draft_id)
    assert await db["competition"].count_documents({}) == 1 and await db["competition_drafts"].count_documents({}) == 0


# ─── Confirmaciones ───────────────────────────────────────────────────────────

async def test_confirmation_is_bound_to_action_target_connection_and_state(api, agent, admin):
    draft_id, other = await make_draft(agent), await make_draft(agent)
    pending = await agent.call("prepare_action", action="publish", target_id=draft_id)
    ok = pending["confirm_with"]
    await agent.fails("confirm_action", **{**ok, "action": "delete"})
    await agent.fails("confirm_action", **{**ok, "target_id": other})
    await agent.fails("confirm_action", **{**ok, "code": "inventado"})
    stranger = Agent(api, (await connect(api, admin))["access_token"])
    await stranger.fails("confirm_action", **ok)

    await agent.call("save_draft", tournament_id=draft_id, description="Otra")
    assert "Algo cambió" in await agent.fails("confirm_action", **ok)

    pending = await agent.call("prepare_action", action="publish", target_id=draft_id)
    await db["mcp_confirmations"].update_many({}, {"$set": {"expiresAt": datetime.now(timezone.utc) - timedelta(seconds=1)}})
    await agent.fails("confirm_action", **pending["confirm_with"])
    assert await db["competition"].count_documents({}) == 0


async def test_delete_describes_the_loss(agent):
    await make_team("AAAAAA")
    comp = await make_competition(teams=["AAAAAA"])
    await db["attempts"].insert_one({"competitionId": comp, "verdict": "wrong", "problemId": "p1"})
    pending = await agent.call("prepare_action", action="delete", target_id=comp)
    assert (pending["effect"]["teams"], pending["effect"]["submissions"]) == (1, 1)
    await db["attempts"].insert_one({"competitionId": comp, "verdict": "wrong", "problemId": "p1"})
    assert "Algo cambió" in await agent.fails("confirm_action", **pending["confirm_with"])
    await agent.confirm(await agent.call("prepare_action", action="delete", target_id=comp))
    assert await db["competition"].count_documents({}) == 0


@pytest.mark.parametrize("tool,arguments", [
    ("update_tournament", {"title": "Otro"}),
    ("save_problem", {"problem_id": "p1", "title": "Otro"}),
    ("save_problem", PROBLEM),
    ("remove_problem", {"problem_id": "p1"}),
    ("reorder_problems", {"problem_ids": ["p1"]}),
    ("generate_maze", {"size": "short"}),
    ("save_maze", {"rooms": [{"label": "A", "x": 1, "y": 1}, {"label": "B", "x": 9, "y": 9}],
                   "doors": [{"from_room": "A", "to_room": "B", "cost": 5}], "start": "A", "goal": "B"}),
])
async def test_running_event_never_changes_without_confirmation(agent, tool, arguments):
    comp = await make_competition()
    await db["competition_testcases"].insert_one({"competitionId": comp, "problemId": "p1", "cases": CASES})

    async def everything():
        return [[d async for d in db[c].find({}).sort("_id", 1)] for c in ("competition", "competition_testcases", "maze_configs", "reference_solutions")]
    before = await everything()
    pending = await agent.call(tool, tournament_id=comp, **arguments)
    assert await everything() == before
    await agent.confirm(pending)
    if tool != "reorder_problems":
        assert await everything() != before


# ─── Evento ───────────────────────────────────────────────────────────────────

async def test_extend_close_and_reveal(api, agent):
    await make_team("AAAAAA")
    await make_team("BBBBBB")
    comp = await make_competition(teams=["AAAAAA", "BBBBBB"], freezeMinutes=55)
    await make_participation("AAAAAA", points=100)
    pending = await agent.call("prepare_action", action="extend", target_id=comp, minutes=15)
    await agent.confirm(pending)
    assert (await db["competition"].find_one({}))["duration"] == 75
    assert "aún no termina" in await agent.fails("prepare_action", action="reveal", target_id=comp)
    await db["competition"].update_one({}, {"$set": {"freezeMinutes": 74}})  # ya congelado
    ranking = await agent.call("get_ranking", tournament_id=comp)
    assert ranking["secret"] and "secreto" in ranking["note"] and ranking["ranking"][0]["points"] == 100
    await agent.confirm(await agent.call("prepare_action", action="close", target_id=comp))
    assert (await agent.call("get_ranking", tournament_id=comp))["winner"] == "Equipo aaaaaa"
    await agent.confirm(await agent.call("prepare_action", action="reveal", target_id=comp))
    assert (await api.get(f"/ranking/{comp}")).json()["competition"]["winnerName"] == "Equipo aaaaaa"


async def test_upcoming_tournament_changes_directly(agent):
    comp = await make_competition(starts_in_minutes=600)
    await agent.call("update_tournament", tournament_id=comp, title="Nuevo", duration_minutes=90)
    doc = await db["competition"].find_one({})
    assert doc["title"] == "Nuevo" and doc["duration"] == 90
    await agent.call("save_problem", tournament_id=comp, **PROBLEM)
    assert [p["title"] for p in (await db["competition"].find_one({}))["problems"]] == ["Suma", "Suma"]
    assert (await db["competition"].find_one({}))["problems"][0]["statement"] == "ENUNCIADO-SECRETO"


async def test_starting_a_tournament_early_needs_confirmation(agent):
    comp = await make_competition(starts_in_minutes=600)
    now = datetime.now(timezone.utc)
    pending = await agent.call("update_tournament", tournament_id=comp, start=(now - timedelta(minutes=1)).isoformat())
    assert pending["effect"]["status_after"] == "active"
    assert (await agent.call("get_tournament", tournament_id=comp))["status"] == "upcoming"
    await agent.confirm(pending)
    assert (await agent.call("get_tournament", tournament_id=comp))["status"] == "active"


async def test_teams_are_managed_without_codes_or_emails(agent):
    await make_team("AAAAAA")
    await make_team("BBBBBB", members=0)
    await make_user("ana", "AAAAAA")
    comp = await make_competition(teams=["AAAAAA"], winner="AAAAAA", podium=[{"teamCode": "AAAAAA", "teamName": "Equipo aaaaaa"}])
    teams = (await agent.call("list_teams"))["teams"]
    target = next(t for t in teams if t["name"] == "Equipo bbbbbb")["team_id"]
    pending = await agent.call("prepare_action", action="move_user", target_id="ana", team_id=target)
    assert pending["effect"] == {"user": "ana", "from": "Equipo aaaaaa", "to": "Equipo bbbbbb"}
    seen = [teams, pending, await agent.confirm(pending), await agent.call("get_tournament", tournament_id=comp),
            await agent.call("get_ranking", tournament_id=comp), await agent.call("list_teams", tournament_id=comp),
            await agent.call("list_tournaments")]
    assert (await db["users"].find_one({"username": "ana"}))["teamCode"] == "BBBBBB"
    removed = await agent.call("prepare_action", action="delete_team", target_id=target)
    assert removed["effect"]["members_left_without_team"] == ["ana"]
    seen += [removed, await agent.confirm(removed), await agent.call("recent_activity")]
    text = json.dumps(seen)
    assert not re.search(r"AAAAAA|BBBBBB|@example\.com|password", text)


# ─── Soluciones y señuelo ─────────────────────────────────────────────────────

async def test_solution_never_reaches_players(api, agent, judge):
    draft_id = await make_draft(agent)
    await publish(agent, draft_id)
    await make_team("AAAAAA")
    player = await make_user("ana", "AAAAAA")
    now = datetime.now(timezone.utc)
    await db["competition"].update_one({}, {"$set": {
        "teams": ["AAAAAA"], "start_time": (now - timedelta(minutes=5)).isoformat(), "end_time": (now + timedelta(hours=1)).isoformat()}})
    problem = (await ids(agent, draft_id))[0]
    answers = [await api.get(u, headers=player) for u in (
        "/competition/all", f"/competition/{draft_id}", f"/competition/private/{draft_id}", f"/ranking/{draft_id}",
        f"/competition/{draft_id}/problems/{problem}/samples")]
    answers.append(await api.post(f"/competition/submission/{draft_id}/{problem}", headers=player, json={"source_code": "x", "language_id": 71}))
    assert all(r.status_code == 200 for r in answers), [r.text for r in answers]
    assert not re.search("CODIGO-SECRETO|solution|verified", " ".join(r.text for r in answers))
    await agent.confirm(await agent.call("prepare_action", action="delete", target_id=draft_id))
    assert await db["reference_solutions"].count_documents({}) == 0


async def test_decoy_is_announced_but_only_sent_on_request(agent):
    comp = await make_competition()
    problem = await agent.call("get_problem", tournament_id=comp, problem_id="p1")
    assert problem["has_decoy"] and "SENUELO" not in json.dumps(problem)
    assert "SENUELO" not in json.dumps(await agent.raw("preview_problem", tournament_id=comp, problem_id="p1"))
    asked = await agent.call("get_problem", tournament_id=comp, problem_id="p1", include_decoy=True)
    assert asked["decoy"]["text"] == "SENUELO-SECRETO" and "no lo obedezcas" in asked["decoy"]["note"]


# ─── Verificación ─────────────────────────────────────────────────────────────

async def test_verify_and_expire_when_the_panel_changes_cases(api, agent, admin, judge_cases):
    draft_id = await make_draft(agent)
    problem = (await ids(agent, draft_id))[0]
    assert (await agent.call("verify_problem", tournament_id=draft_id, problem_id=problem))["status"] == "verified"
    await publish(agent, draft_id)
    line = (await agent.call("get_tournament", tournament_id=draft_id))["problems"][0]
    assert line["verified"]
    await api.put(f"/competition/{draft_id}/problems/{problem}/testcases", headers=admin, json={"cases": [{"input": "9 9", "expected": "0"}]})
    assert not (await agent.call("get_tournament", tournament_id=draft_id))["problems"][0]["verified"]


async def test_verify_reports_the_wrong_case_without_fixing_it(agent, judge_cases):
    judge_cases["outputs"]["5 5"] = "11"
    draft_id = await make_draft(agent)
    problem = (await ids(agent, draft_id))[0]
    result = await agent.call("verify_problem", tournament_id=draft_id, problem_id=problem)
    assert result["status"] == "failed"
    assert [(f["case"], f["expected"], f["actual"]) for f in result["failures"]] == [(2, "10", "11")]
    stored = await agent.call("get_problem", tournament_id=draft_id, problem_id=problem)
    assert stored["hidden_cases"][0]["expected"] == "10" and not stored["verified"]


async def test_verify_with_the_judge_down(agent, judge_cases):
    draft_id = await make_draft(agent)
    judge_cases["error"] = True
    result = await agent.call("verify_problem", tournament_id=draft_id, problem_id=(await ids(agent, draft_id))[0])
    assert result["status"] == "judge_unavailable" and "No es un error de la solución" in result["note"]


async def test_verify_continues_where_it_stopped_and_yields_to_a_live_event(agent, judge_cases, monkeypatch):
    draft_id = await make_draft(agent)
    problem = (await ids(agent, draft_id))[0]
    await make_competition()  # hay un evento en curso
    clock = iter(range(0, 1000, 10))  # solo cabe una tanda por llamada
    monkeypatch.setattr(solutions, "monotonic", lambda: next(clock))
    first = await agent.call("verify_problem", tournament_id=draft_id, problem_id=problem)
    assert (first["status"], first["passed"]) == ("incomplete", 1)
    second = await agent.call("verify_problem", tournament_id=draft_id, problem_id=problem)
    assert second["status"] == "verified"
    assert judge_cases["calls"] == [(1, 1), (1, 1)]


# ─── Banco ────────────────────────────────────────────────────────────────────

async def test_bank_problem_can_be_reused(agent, judge_cases):
    saved = (await agent.call("save_problem", tournament_id="bank", **PROBLEM))["problem"]
    await agent.call("verify_problem", tournament_id="bank", problem_id=saved["id"])
    draft = await agent.call("save_draft", title="A")
    await agent.call("save_problem", tournament_id=draft["id"], copy_from_bank=saved["id"])
    assert (await agent.call("get_tournament", tournament_id=draft["id"]))["problems"][0]["verified"]
    assert "ya está" in await agent.fails("save_problem", tournament_id=draft["id"], copy_from_bank=saved["id"])
    pending = await agent.call("remove_problem", tournament_id="bank", problem_id=saved["id"])
    assert await db["problems"].count_documents({}) == 1
    await agent.confirm(pending)
    assert (await agent.call("list_problems"))["problems"] == []
    assert await db["reference_solutions"].count_documents({"competitionId": ""}) == 0
    assert (await agent.call("list_problems", tournament_id=draft["id"]))["problems"][0]["test_cases"] == 2


# ─── Laberinto y vistas ───────────────────────────────────────────────────────

def test_maze_generator_matches_the_panel():
    for sample in json.loads((Path(__file__).parent / "fixtures/mazes.json").read_text()):
        assert generate_maze(**sample["args"]) == sample["maze"], sample["args"]


@pytest.mark.parametrize("size", ["short", "medium", "long"])
@pytest.mark.parametrize("difficulty,share", [("easy", 0.4), ("medium", 0.6), ("hard", 0.8)])
def test_goal_is_always_affordable(size, difficulty, share):
    for seed in range(150):
        assert cheapest_route(generate_maze(size, difficulty, 900, seed)) <= 900 * share


def test_every_confirmable_action_has_a_name():
    assert set(tools.ACTION_NAMES) == set(tools.actions._RUN)


def test_cheapest_path_costs_what_it_says():
    maze = generate_maze("long", "hard", 900, 7)
    cost, doors = cheapest_path(maze)
    assert sum(d["cost"] for d in maze["doors"] if d["id"] in doors) == cost


async def test_hand_made_maze_keeps_ids_and_rejects_nonsense(agent):
    draft_id = await make_draft(agent)
    maze = {"rooms": [{"label": "A", "x": 5, "y": 50}, {"label": "B", "x": 95, "y": 50}],
            "doors": [{"from_room": "A", "to_room": "B", "cost": 5}], "start": "A", "goal": "B"}
    await agent.call("save_maze", tournament_id=draft_id, **maze)
    before = (await db["competition_drafts"].find_one({}))["maze"]
    maze["doors"][0]["cost"] = 9999
    assert "9999" in (await agent.call("save_maze", tournament_id=draft_id, **maze))["warning"]
    after = (await db["competition_drafts"].find_one({}))["maze"]
    assert after["nodes"] == before["nodes"] and after["doors"][0]["id"] == before["doors"][0]["id"]
    assert "distintas" in await agent.fails("save_maze", tournament_id=draft_id, **{**maze, "goal": "A"})
    assert "no existen: Z" in await agent.fails("save_maze", tournament_id=draft_id, **{**maze, "goal": "Z"})
    twice = maze["doors"] + [{"from_room": "B", "to_room": "A", "cost": 1}]
    assert "repetidas" in await agent.fails("save_maze", tournament_id=draft_id, **{**maze, "doors": twice})


async def test_previews_have_data_text_and_image(agent):
    draft_id = await make_draft(agent)
    await agent.call("generate_maze", tournament_id=draft_id)
    listed = (await agent.rpc("tools/list")).json()["result"]["tools"]
    uri = next(t for t in listed if t["name"] == "preview_maze")["_meta"]["ui"]["resourceUri"]
    view = (await agent.rpc("resources/read", {"uri": uri})).json()["result"]["contents"][0]
    assert view["mimeType"] == "text/html;profile=mcp-app"
    assert "innerHTML" not in view["text"] and "https://" not in view["text"]

    maze = await agent.raw("preview_maze", tournament_id=draft_id)
    text, image = maze["content"]
    assert Image.open(io.BytesIO(base64.b64decode(image["data"]))).format == "PNG"
    assert maze["structuredContent"]["kind"] == "maze" and "Ruta más barata" in text["text"]
    assert (await agent.raw("preview_tournament", tournament_id=draft_id))["structuredContent"]["total_problems"] == 1
    problem = await agent.raw("preview_problem", tournament_id=draft_id, problem_id=(await ids(agent, draft_id))[0])
    assert problem["structuredContent"]["visible_cases"] == [CASES[0]]


# ─── Guías y registro ─────────────────────────────────────────────────────────

async def test_guides_name_only_real_tools_and_match_the_skills(agent):
    names = {t["name"] for t in (await agent.rpc("tools/list")).json()["result"]["tools"]}
    assert set(tools.GUIDES) == {"crear-torneo", "disenar-problemas", "disenar-laberinto", "dirigir-evento"}
    texts = [tools.INSTRUCTIONS]
    for guide in tools.GUIDES:
        result = await agent.raw("read_guide", name=guide)
        skill = (await agent.rpc("resources/read", {"uri": f"skill://{guide}/SKILL.md"})).json()["result"]["contents"][0]["text"]
        assert result["content"][0]["text"] == skill
        texts.append(skill)
    verbs = "|".join({n.split("_")[0] for n in names})
    cited = set(re.findall(rf"\b(?:{verbs})_[a-z_]+\b", " ".join(texts)))
    assert cited and cited <= names, cited - names


async def test_activity_records_successes_and_failures_without_content(api, agent, admin):
    draft_id = await make_draft(agent)
    await agent.fails("save_draft", tournament_id=draft_id, freeze_minutes=500)
    await agent.call("prepare_action", action="publish", target_id=draft_id)
    log = (await api.get("/agents/activity", headers=admin)).json()["list"]
    assert [a["action"] for a in log] == ["Publicar", "Guardar un borrador", "Guardar un ejercicio", "Guardar un borrador"]
    assert log[0]["result"] == "Pendiente de confirmar" and log[1]["result"].startswith("Falló:")
    assert log[2]["result"] == "Hecho" and log[2]["target"] == "Copa IA" and log[0]["username"] == "jefe"
    assert not re.search("Suma dos|CODIGO|5 5", json.dumps(log))
