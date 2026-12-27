"""Lo que se confirma antes de aplicarse.

`propose` describe el efecto y entrega un código ligado a conexión, acción, objeto y
estado actual. `confirm` lo gasta y aplica exactamente lo descrito."""
import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from mcp.server.mcpserver.exceptions import ToolError

from app.database import db
from app.mcp.audit import Caller, current_caller
from app.mcp.content import check_schedule, load, load_bank_problem, missing_to_publish
from app.models_entity.competition import CompetitionUpdate, ProblemCreate, RequestCompetition
from app.models_entity.maze import MazeConfig
from app.routes.competition import delete_competition, reveal_results, store_competition, update_competition
from app.routes.maze import create_or_update_maze
from app.routes.problems import delete_problem
from app.routes.teams import admin_delete_team
from app.routes.users import MoveUserRequest, admin_move_user
from app.services.public_view import public_team_id
from app.services.schedule import end_of, start_of
from app.services.solutions import delete_solutions, save_solution
from app.services.testcases import save_competition_cases

VALID_FOR = timedelta(minutes=10)
# Un intento de publicar que murió a mitad se puede repetir pasado este tiempo.
STUCK_AFTER = timedelta(minutes=2)


# ─── Objetos ──────────────────────────────────────────────────────────────────

async def find_team(team_id: str) -> dict:
    async for team in db["teams"].find({}):
        if public_team_id(team["code"]) == team_id:
            return team
    raise ToolError(f"No existe un equipo con id «{team_id}». Búscalo con list_teams")


async def find_user(username: str) -> dict:
    user = await db["users"].find_one({"username": username}, {"password": 0})
    if not user:
        raise ToolError(f"No existe el usuario «{username}»")
    return user


async def members_of(code: str) -> list[str]:
    return sorted([u["username"] async for u in db["users"].find({"teamCode": code}, {"username": 1})])


# ─── Ejecución ────────────────────────────────────────────────────────────────

async def _publish(draft_id: str, _args: dict, caller: Caller) -> dict:
    tournament = await load(draft_id)
    if not tournament.draft:
        raise ToolError("Ese torneo ya está publicado")
    if missing := missing_to_publish(tournament):
        raise ToolError(f"Falta para publicar: {'; '.join(missing)}")
    now = datetime.now(timezone.utc)
    draft = await db["competition_drafts"].find_one_and_update(
        {"id": draft_id, "version": tournament.version,
         "$or": [{"publishingAt": None}, {"publishingAt": {"$lt": now - STUCK_AFTER}}]},
        {"$set": {"publishingAt": now}},
    )
    if not draft:
        raise ToolError("El borrador cambió o ya se está publicando. Revisa su estado e inténtalo otra vez")
    try:
        # El laberinto va primero: así nunca hay un torneo visible sin el suyo.
        if draft.get("maze"):
            await create_or_update_maze(draft_id, MazeConfig(**draft["maze"]), caller.admin)
        # Un intento anterior pudo morir después de crearlo.
        if not await db["competition"].find_one({"id": draft_id}, {"_id": 1}):
            start, end = start_of(tournament.doc), end_of(tournament.doc)
            await store_competition(RequestCompetition(
                title=draft["title"], description=draft["description"], maxTeamSize=draft["maxTeamSize"],
                date=start, start_time=start, end_time=end, duration=draft["duration"], status="upcoming",
                rules=draft["rules"], scoring=draft["scoring"], scoringPolicy=draft.get("scoringPolicy"),
                freezeMinutes=draft.get("freezeMinutes"), problems=[ProblemCreate(**p) for p in draft["problems"]],
            ), draft_id)
    except Exception:
        await db["competition_drafts"].update_one({"id": draft_id}, {"$unset": {"publishingAt": ""}})
        raise
    await db["competition_drafts"].delete_one({"id": draft_id})
    return {"message": "Torneo publicado", "tournament_id": draft_id}


async def _delete(tournament_id: str, _args: dict, caller: Caller) -> dict:
    deleted = await db["competition_drafts"].delete_one({"id": tournament_id, "publishingAt": None})
    if deleted.deleted_count:
        await delete_solutions(tournament_id)
        return {"message": "Borrador eliminado"}
    return await delete_competition(tournament_id, caller.admin)


async def _update(tournament_id: str, args: dict, caller: Caller) -> dict:
    return await update_competition(tournament_id, CompetitionUpdate(**args), caller.admin)


async def _close(tournament_id: str, _args: dict, caller: Caller) -> dict:
    return await _update(tournament_id, {"status": "completed"}, caller)


async def _reveal(tournament_id: str, _args: dict, caller: Caller) -> dict:
    return await reveal_results(tournament_id, caller.admin)


async def _move_user(username: str, args: dict, caller: Caller) -> dict:
    user = await find_user(username)
    code = (await find_team(args["team_id"]))["code"] if args.get("team_id") else ""
    await admin_move_user(str(user["_id"]), MoveUserRequest(teamCode=code), caller.admin)
    return {"message": "Usuario actualizado"}  # la ruta devuelve el código del equipo


async def _delete_team(team_id: str, _args: dict, caller: Caller) -> dict:
    return await admin_delete_team((await find_team(team_id))["code"], caller.admin)


async def _save_problem(tournament_id: str, args: dict, _caller: Caller) -> dict:
    """Toca solo este problema: otro cambio simultáneo en el panel no se pierde."""
    problem, problem_id = args["problem"], args["problem"]["id"]
    if args.get("cases"):
        await save_competition_cases(tournament_id, problem_id, args["cases"])
    if args["is_new"]:
        result = await db["competition"].update_one(
            {"id": tournament_id, "problems.id": {"$ne": problem_id}}, {"$push": {"problems": problem}})
    else:
        result = await db["competition"].update_one(
            {"id": tournament_id, "problems.id": problem_id},
            {"$set": {f"problems.$.{key}": problem.get(key) for key in problem if key != "id"}})
    if not result.matched_count:
        raise ToolError("El torneo cambió mientras se guardaba. Consulta su estado e inténtalo otra vez")
    if solution := args.get("solution"):
        await save_solution(tournament_id, problem_id, solution["code"], solution["language_id"], solution.get("verified"))
    return {"message": "Problema guardado", "problem_id": problem_id}


async def _remove_problem(tournament_id: str, args: dict, _caller: Caller) -> dict:
    await db["competition"].update_one({"id": tournament_id}, {"$pull": {"problems": {"id": args["problem_id"]}}})
    await delete_solutions(tournament_id, args["problem_id"])
    return {"message": "Problema retirado del torneo"}


async def _reorder(tournament_id: str, args: dict, _caller: Caller) -> dict:
    doc = await db["competition"].find_one({"id": tournament_id}, {"problems": 1}) or {"problems": []}
    by_id = {p["id"]: p for p in doc["problems"]}
    if sorted(by_id) != sorted(args["problem_ids"]):
        raise ToolError("Los problemas del torneo cambiaron. Consulta su estado e inténtalo otra vez")
    result = await db["competition"].update_one(
        {"id": tournament_id, "problems": doc["problems"]}, {"$set": {"problems": [by_id[i] for i in args["problem_ids"]]}})
    if not result.matched_count:
        raise ToolError("Los problemas del torneo cambiaron. Inténtalo otra vez")
    return {"message": "Orden actualizado"}


async def _save_maze(tournament_id: str, args: dict, caller: Caller) -> dict:
    return await create_or_update_maze(tournament_id, MazeConfig(**args["maze"]), caller.admin)


async def _delete_bank_problem(problem_id: str, _args: dict, caller: Caller) -> dict:
    return await delete_problem(problem_id, caller.admin)


_RUN = {
    "publish": _publish, "delete": _delete, "close": _close, "extend": _update, "reveal": _reveal,
    "move_user": _move_user, "delete_team": _delete_team, "update_tournament": _update,
    "save_problem": _save_problem, "remove_problem": _remove_problem, "reorder_problems": _reorder,
    "save_maze": _save_maze, "delete_bank_problem": _delete_bank_problem,
}


# ─── Confirmación ─────────────────────────────────────────────────────────────

async def _state(action: str, target_id: str) -> str:
    """Huella de lo que el resumen describió: si cambia, hay que volver a mostrarlo."""
    if action == "move_user":
        seen = [(await find_user(target_id)).get("teamCode")]
    elif action == "delete_team":
        team = await find_team(target_id)
        seen = [team["teamName"], await members_of(team["code"])]
    elif action == "delete_bank_problem":
        problem, cases, _ = await load_bank_problem(target_id)
        seen = [problem, cases]
    else:
        t = await load(target_id)
        seen = [t.version, {k: t.doc.get(k) for k in (
            "status", "title", "description", "rules", "maxTeamSize", "scoring", "scoringPolicy", "freezeMinutes",
            "date", "start_time", "end_time", "duration", "problems", "resultsRevealed")}, t.cases, t.maze]
        if action == "delete":
            seen += [t.doc.get("teams"), await count_submissions(target_id)]
    return hashlib.sha256(json.dumps(seen, default=str, sort_keys=True).encode()).hexdigest()


async def count_submissions(tournament_id: str) -> int:
    return await db["attempts"].count_documents({"competitionId": tournament_id})


async def propose(action: str, target_id: str, effect: dict, args: dict | None = None) -> dict:
    code, now = secrets.token_urlsafe(12), datetime.now(timezone.utc)
    await db["mcp_confirmations"].insert_one({
        "codeHash": hashlib.sha256(code.encode()).hexdigest(), "connectionId": current_caller().connection_id,
        "action": action, "targetId": target_id, "args": json.dumps(args or {}, default=str),
        "state": await _state(action, target_id), "expiresAt": now + VALID_FOR,
    })
    return {
        "status": "confirmation_required", "nothing_changed_yet": True, "effect": effect,
        "confirm_with": {"action": action, "target_id": target_id, "code": code},
        "next_step": "Muestra este efecto al administrador. Si lo aprueba, llama a confirm_action con confirm_with. "
                     "Vence en 10 minutos.",
    }


async def confirm(action: str, target_id: str, code: str) -> dict:
    caller = current_caller()
    doc = await db["mcp_confirmations"].find_one_and_delete({
        "codeHash": hashlib.sha256(code.encode()).hexdigest(), "connectionId": caller.connection_id,
        "action": action, "targetId": target_id, "expiresAt": {"$gt": datetime.now(timezone.utc)},
    })
    if not doc:
        raise ToolError("Esa confirmación no es válida: venció, ya se usó o es de otra acción. Pide un resumen nuevo")
    if doc["state"] != await _state(action, target_id):
        raise ToolError("Algo cambió desde el resumen. No se aplicó nada: pide uno nuevo y vuelve a mostrarlo")
    return await _RUN[action](target_id, json.loads(doc["args"]), caller)


async def apply_or_propose(tournament, action: str, effect: dict, args: dict, *, sensitive: bool = False) -> dict:
    """Con el torneo en juego o terminado, o si el cambio es delicado, pide confirmación; antes, aplica directamente."""
    if tournament.needs_confirmation or sensitive:
        return await propose(action, tournament.id, effect, args)
    return await _RUN[action](tournament.id, args, current_caller())


# ─── Borradores ───────────────────────────────────────────────────────────────

async def update_draft(tournament, changes: dict) -> None:
    check_schedule({**tournament.doc, **changes})
    result = await db["competition_drafts"].update_one(
        {"id": tournament.id, "version": tournament.version, "publishingAt": None},
        {"$set": {**changes, "updatedAt": datetime.now(timezone.utc)}, "$inc": {"version": 1}},
    )
    if not result.matched_count:
        raise HTTPException(status_code=409, detail="El borrador cambió mientras se guardaba. Consúltalo e inténtalo otra vez")
