from datetime import datetime, timezone
from fastapi.responses import JSONResponse
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.database import db
from app.models_entity.maze import MazeConfig
from app.routes.auth import get_current_user, require_admin
from app.services.competition_lifecycle import announce_end, count_participants, sync_competition_status
from app.services.maze_routes import cheapest_route, progress_as_of
from app.services.participations import as_of, get_participation, get_participations
from app.services.public_view import hide_team_codes
from app.services.schedule import freeze_cutoff
from app.services.scoring import minimum_total
from app.services.websocket_manager import manager

router = APIRouter()


@router.post("/{competitionId}")
async def create_or_update_maze(
    competitionId: str,
    config: MazeConfig,
    _user: dict = Depends(require_admin),
):
    config.competitionId = competitionId
    doc = config.model_dump(mode="json")
    await db["maze_configs"].replace_one({"competitionId": competitionId}, doc, upsert=True)
    # Quien esté en una sala o haya abierto una puerta que ya no existe quedaría
    # atrapado: vuelve al inicio y, sin progreso, recupera los puntos gastados.
    await db["maze_progress"].delete_many({
        "competitionId": competitionId,
        "$or": [
            {"currentNodeId": {"$nin": [n.id for n in config.nodes]}},
            {"unlockedDoors": {"$elemMatch": {"$nin": [d.id for d in config.doors]}}},
        ],
    })

    # No se rechaza: el admin puede querer un laberinto que exija ir rápido.
    warning = None
    competition = await db["competition"].find_one({"id": competitionId})
    cheapest = cheapest_route(doc)
    if cheapest is None:
        warning = "No hay ninguna ruta entre el inicio y la meta."
    elif competition and cheapest > (guaranteed := minimum_total(competition)):
        warning = (
            f"La ruta más barata cuesta {cheapest} puntos, pero un equipo que resuelva todo tarde y con "
            f"fallos puede ganar solo {guaranteed}. Abarata puertas para que la meta siempre sea alcanzable."
        )
    return {"message": "Laberinto configurado", "warning": warning}


def _visited_nodes(config: dict, current_node_id: str, unlocked_doors: list[str]) -> set[str]:
    """Nodos donde el equipo ya estuvo parado: la salida, su posición actual y
    los extremos de toda puerta que abrió."""
    unlocked = set(unlocked_doors)
    visited = {config["startNodeId"], current_node_id}
    for door in config.get("doors", []):
        if door["id"] in unlocked:
            visited.add(door["from_node"])
            visited.add(door["to_node"])
    return visited


def _visible_ids(config: dict, current_node_id: str, unlocked_doors: list[str]) -> tuple[set[str], set[str]]:
    """Fog-of-war: lo que un equipo ve es su territorio explorado (todos los nodos
    visitados, no solo el actual) más la frontera: las puertas cerradas que tocan
    cualquiera de esos nodos. Así, al avanzar de A a B, no pierde de vista las
    opciones que dejó abiertas en A. El resto del laberinto (incluida la meta)
    sigue oculto hasta explorarlo."""
    doors = config.get("doors", [])
    unlocked = set(unlocked_doors)
    visited = _visited_nodes(config, current_node_id, unlocked_doors)

    visible_door_ids = set(unlocked)
    visible_node_ids = set(visited)

    for door in doors:
        if door["id"] in unlocked:
            continue
        if door["from_node"] in visited or door["to_node"] in visited:
            # Puerta de frontera: se ve, y se ve a dónde lleva, pero el nodo del
            # otro lado no cuenta como visitado (no expande la frontera).
            visible_door_ids.add(door["id"])
            visible_node_ids.add(door["from_node"])
            visible_node_ids.add(door["to_node"])

    return visible_node_ids, visible_door_ids


def _apply_fog_of_war(config: dict, teams: list[dict], my_team_code: str | None) -> tuple[dict, list[dict]]:
    my_team = next((t for t in teams if t["teamCode"] == my_team_code), None)
    current_node_id = my_team["currentNodeId"] if my_team else config["startNodeId"]
    unlocked_doors = my_team["unlockedDoors"] if my_team else []

    visible_node_ids, visible_door_ids = _visible_ids(config, current_node_id, unlocked_doors)

    goal_id = config.get("goalNodeId")
    if config.get("hiddenGoal"):
        # La meta solo se identifica como tal cuando el equipo la pisa. Mientras
        # sea apenas un nodo de frontera (visible desde un nodo adyacente pero
        # todavía no visitado) se muestra como cualquier otro nodo sin explorar:
        # nada de 🏆 ni de "esta es la meta / ganaste" antes de llegar.
        goal_visible = goal_id in _visited_nodes(config, current_node_id, unlocked_doors)
    else:
        # Comportamiento clásico: la meta se revela en cuanto entra en el campo
        # de visión, aunque el equipo aún no haya llegado.
        goal_visible = goal_id in visible_node_ids

    # El nombre de una sala es una pista: solo se conoce al visitarla.
    visited = _visited_nodes(config, current_node_id, unlocked_doors)
    fogged_config = {
        **config,
        "nodes": [
            n if n["id"] in visited else {**n, "label": ""}
            for n in config.get("nodes", []) if n["id"] in visible_node_ids
        ],
        "doors": [d for d in config.get("doors", []) if d["id"] in visible_door_ids],
        "goalNodeId": goal_id if goal_visible else "",
    }

    fogged_teams = []
    for t in teams:
        if t["teamCode"] == my_team_code:
            fogged_teams.append(t)
            continue
        fogged_teams.append({
            **t,
            "currentNodeId": t["currentNodeId"] if t["currentNodeId"] in visible_node_ids else None,
            "unlockedDoors": [d for d in t["unlockedDoors"] if d in visible_door_ids],
        })

    return fogged_config, fogged_teams


@router.get("/{competitionId}/state")
async def get_maze_state(competitionId: str, user: dict = Depends(get_current_user)):
    config = await db["maze_configs"].find_one({"competitionId": competitionId}, {"_id": 0})
    if not config:
        raise HTTPException(status_code=404, detail="Laberinto no configurado para esta competencia")

    raw_progress = await db["maze_progress"].find(
        {"competitionId": competitionId}, {"_id": 0}
    ).to_list(length=200)
    progress_by_team = {p["teamCode"]: p for p in raw_progress}

    # Un equipo solo obtiene un documento en maze_progress cuando intenta abrir
    # su primera puerta ($setOnInsert en /unlock). Si solo iteramos raw_progress,
    # un equipo recién inscrito que aún no abrió ninguna puerta queda fuera de
    # la lista y el frontend ve availablePoints=0 aunque sí tenga puntos —
    # por eso una puerta que cuesta exactamente lo que el equipo tiene parece
    # "no alcanzarle". Partimos de los equipos inscritos en la competencia para
    # que todos aparezcan desde el principio.
    competition = await db["competition"].find_one(
        {"id": competitionId}, {"_id": 0, "problems.statement": 0, "problems.hidden_instructions": 0}
    ) or {"id": competitionId}
    registered_team_codes = competition.get("teams", [])
    all_team_codes = list(dict.fromkeys([*registered_team_codes, *progress_by_team.keys()]))

    participations = await get_participations(competition)
    team_docs = {
        t["code"]: t async for t in db["teams"].find(
            {"code": {"$in": all_team_codes}}, {"_id": 0, "code": 1, "teamName": 1, "avatar": 1}
        )
    }
    my_team_code = user.get("teamCode")
    # Con el ranking congelado, de los rivales se ve dónde estaban en el corte.
    cutoff = None if user.get("is_admin", False) else freeze_cutoff(competition)
    teams = []
    for team_code in all_team_codes:
        p = progress_by_team.get(team_code, {})
        participation = participations.get(team_code, {})
        if team_code != my_team_code:
            p = progress_as_of(p, cutoff)
            participation = as_of(participation, competition, cutoff)
        team = team_docs.get(team_code)
        spent = p.get("spentPoints", 0)
        earned = participation.get("points", 0)
        teams.append({
            "teamCode": team_code,
            "teamName": team.get("teamName", "Equipo") if team else "Equipo eliminado",
            "avatar": team.get("avatar", "") if team else "",
            "currentNodeId": p.get("currentNodeId", config.get("startNodeId")),
            "unlockedDoors": p.get("unlockedDoors", []),
            "spentPoints": spent,
            "earnedPoints": earned,
            "availablePoints": earned - spent,
        })

    if config.get("fogOfWar") and not user.get("is_admin", False):
        config, teams = _apply_fog_of_war(config, teams, my_team_code)

    # Directo, sin que FastAPI recorra los datos: con muchos equipos es lo más caro.
    # No lleva X-Refresh-Token; el token se renueva con la vista privada, que se pide a la vez.
    return JSONResponse({"config": config, "teams": hide_team_codes(teams), "frozen": cutoff is not None})


async def _require_playing(competitionId: str, team_code: str) -> dict:
    competition = await db["competition"].find_one({"id": competitionId})
    if not competition:
        raise HTTPException(status_code=404, detail="Competencia no encontrada")
    competition = await sync_competition_status(competition)
    status = competition.get("status")
    if status != "active":
        if status == "completed":
            raise HTTPException(status_code=400, detail="El juego ya terminó: el podio (top 3) está completo")
        raise HTTPException(status_code=400, detail="La competencia no está en curso")
    if team_code not in (competition.get("teams") or []):
        raise HTTPException(status_code=403, detail="Tu equipo no está inscrito en esta competencia")
    return competition


async def _register_goal_arrival(
    competition: dict,
    config: dict,
    team_code: str,
    target_node: str | None,
) -> tuple[bool, int | None, bool]:
    """🏁 El equipo pisó el nodo meta. El juego no termina con el primer equipo,
    sino cuando se completa el PODIO (los primeros 3 en llegar).
    Con el ranking congelado la llegada se guarda en secreto: no se anuncia, no
    se dice la posición y se sigue jugando hasta la hora final.
    Devuelve (llegó, posición_en_podio, podio_completo)."""
    competitionId = competition["id"]
    if target_node != config.get("goalNodeId"):
        return False, None, False

    # Cupos del podio: 3, o menos si hay menos equipos inscritos.
    registered = len(competition.get("teams", []))
    podium_target = min(3, registered) if registered else 3

    finisher_team = await db["teams"].find_one({"code": team_code}, {"_id": 0, "teamName": 1})
    finisher_name = finisher_team.get("teamName", "Equipo") if finisher_team else "Equipo"

    # Inserción atómica en el podio: solo si la competencia sigue activa,
    # este equipo aún no está en el podio y queda cupo (< podium_target).
    added = await db["competition"].update_one(
        {
            "id": competitionId,
            "status": {"$nin": ["completed", "inactive"]},
            "podium.teamCode": {"$ne": team_code},
            "$expr": {"$lt": [{"$size": {"$ifNull": ["$podium", []]}}, podium_target]},
        },
        {"$push": {"podium": {
            "teamCode": team_code,
            "teamName": finisher_name,
            "finished_at": datetime.now(timezone.utc).isoformat(),
        }}},
    )

    if added.modified_count != 1:
        return True, None, False

    if freeze_cutoff(competition) is not None:
        return True, None, False

    comp_now = await db["competition"].find_one({"id": competitionId}, {"_id": 0, "podium": 1})
    podium = comp_now.get("podium", []) if comp_now else []
    position = next((i for i, p in enumerate(podium, 1) if p["teamCode"] == team_code), len(podium))

    await manager.broadcast(competitionId, {
        "event": "team_finished",
        "data": {
            "teamCode": team_code,
            "teamName": finisher_name,
            "position": position,
            "podiumTarget": podium_target,
        },
    })

    # Podio completo -> termina el juego para todos.
    if position < podium_target:
        return True, position, False

    closing = {
        "status": "completed",
        "winner": podium[0].get("teamCode"),
        "winnerName": podium[0].get("teamName"),
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "participants": await count_participants(competition),
    }
    await db["competition"].update_one({"id": competitionId, "status": {"$ne": "completed"}}, {"$set": closing})
    await announce_end({**competition, **closing, "podium": podium}, goalNodeId=config.get("goalNodeId"))
    return True, position, True


async def _team_code_of(user: dict) -> str:
    user_data = await db["users"].find_one({"username": user.get("username")})
    team_code = user_data.get("teamCode") if user_data else None
    if not team_code:
        raise HTTPException(status_code=400, detail="Usuario sin equipo asignado")
    return team_code


def _step(door_id: str, from_node: str, to_node: str, cost: int, opened: bool = False) -> dict:
    return {
        "door": door_id, "from": from_node, "to": to_node, "cost": cost, "opened": opened,
        "at": datetime.now(timezone.utc).isoformat(),
    }


class UnlockRequest(BaseModel):
    door_id: str


class MoveRequest(BaseModel):
    door_id: str


@router.post("/{competitionId}/move")
async def move_through_door(
    competitionId: str,
    req: MoveRequest,
    user: dict = Depends(get_current_user),
):
    """Retroceder/avanzar por una puerta YA abierta por el equipo. No cuesta
    puntos: la puerta se pagó una sola vez, al abrirla. Sirve para volver a un
    nodo anterior y abrir desde ahí las otras salidas que quedaron pendientes."""
    team_code = await _team_code_of(user)
    competition = await _require_playing(competitionId, team_code)

    config = await db["maze_configs"].find_one({"competitionId": competitionId})
    if not config:
        raise HTTPException(status_code=404, detail="Laberinto no encontrado")

    door = next((d for d in config.get("doors", []) if d["id"] == req.door_id), None)
    if not door:
        raise HTTPException(status_code=404, detail="Puerta no encontrada")

    progress = await db["maze_progress"].find_one(
        {"competitionId": competitionId, "teamCode": team_code}
    )
    current = progress.get("currentNodeId", config["startNodeId"]) if progress else config["startNodeId"]
    unlocked = progress.get("unlockedDoors", []) if progress else []

    if req.door_id not in unlocked:
        raise HTTPException(status_code=400, detail="Esa puerta todavía no está abierta")
    if current == door["from_node"]:
        target_node = door["to_node"]
    elif current == door["to_node"]:
        target_node = door["from_node"]
    else:
        raise HTTPException(status_code=400, detail="Esa puerta no toca tu posición actual")

    await db["maze_progress"].update_one(
        {"competitionId": competitionId, "teamCode": team_code, "currentNodeId": current},
        {
            "$set": {"currentNodeId": target_node},
            "$push": {"history": _step(req.door_id, current, target_node, 0)},
        },
    )

    await manager.announce(competition, team_code, {
        "event": "team_moved",
        "data": {"teamCode": team_code, "doorId": req.door_id, "newNode": target_node},
    })

    # Una puerta abierta que toca la meta implica que el equipo ya pisó la meta al
    # abrirla, así que este movimiento normalmente no gana nada. Lo verificamos
    # igual para que un regreso a la meta no quede fuera del podio por un borde raro.
    won, position, podium_complete = await _register_goal_arrival(
        competition, config, team_code, target_node
    )

    participation = await get_participation(competition, team_code)
    spent = progress.get("spentPoints", 0) if progress else 0
    earned = participation.get("points", 0)

    return {
        "message": "Te moviste",
        "newNode": target_node,
        "availablePoints": earned - spent,
        "reachedGoal": won,
        "position": position,
        "positionHidden": won and freeze_cutoff(competition) is not None,
        "gameOver": podium_complete,
    }


@router.post("/{competitionId}/unlock")
async def unlock_door(
    competitionId: str,
    req: UnlockRequest,
    user: dict = Depends(get_current_user),
):
    door_id = req.door_id

    # El laberinto solo se puede jugar mientras la competencia esté activa.
    # Esto bloquea movimientos una vez que un equipo ganó (status="completed").
    team_code = await _team_code_of(user)
    competition = await _require_playing(competitionId, team_code)

    config = await db["maze_configs"].find_one({"competitionId": competitionId})
    if not config:
        raise HTTPException(status_code=404, detail="Laberinto no encontrado")

    door = next((d for d in config.get("doors", []) if d["id"] == door_id), None)
    if not door:
        raise HTTPException(status_code=404, detail="Puerta no encontrada")

    # Solo valen los puntos ganados en esta misma competencia.
    team_points = (await get_participation(competition, team_code)).get("points", 0)

    # Ensure progress document exists (first unlock creates it at startNodeId)
    await db["maze_progress"].update_one(
        {"competitionId": competitionId, "teamCode": team_code},
        {
            "$setOnInsert": {
                "competitionId": competitionId,
                "teamCode": team_code,
                "unlockedDoors": [],
                "spentPoints": 0,
                "currentNodeId": config["startNodeId"],
            }
        },
        upsert=True,
    )

    # Puertas sin dirección: se pueden cruzar desde cualquiera de sus dos nodos.
    progress = await db["maze_progress"].find_one(
        {"competitionId": competitionId, "teamCode": team_code}
    )
    current = progress.get("currentNodeId", config["startNodeId"]) if progress else config["startNodeId"]
    if current == door["from_node"]:
        target_node = door["to_node"]
    elif current == door["to_node"]:
        target_node = door["from_node"]
    else:
        target_node = None

    result = None
    if target_node is not None:
        # Atomic: adjacency + not already unlocked + affordable
        result = await db["maze_progress"].update_one(
            {
                "competitionId": competitionId,
                "teamCode": team_code,
                "currentNodeId": current,
                "unlockedDoors": {"$ne": door_id},
                "$expr": {"$lte": [{"$add": ["$spentPoints", door["cost"]]}, team_points]},
            },
            {
                "$inc": {"spentPoints": door["cost"]},
                "$addToSet": {"unlockedDoors": door_id},
                "$set": {"currentNodeId": target_node},
                "$push": {"history": _step(door_id, current, target_node, door["cost"], opened=True)},
            },
        )

    if result is None or result.modified_count == 0:
        progress = await db["maze_progress"].find_one(
            {"competitionId": competitionId, "teamCode": team_code}
        )
        current = progress.get("currentNodeId", config["startNodeId"]) if progress else config["startNodeId"]
        spent = progress.get("spentPoints", 0) if progress else 0
        unlocked = progress.get("unlockedDoors", []) if progress else []

        if door["from_node"] != current and door["to_node"] != current:
            raise HTTPException(status_code=400, detail="No puedes abrir esa puerta desde tu posición actual")
        if door_id in unlocked:
            raise HTTPException(status_code=400, detail="Esa puerta ya está abierta")
        available = team_points - spent
        raise HTTPException(
            status_code=400,
            detail=f"Puntos insuficientes. Necesitas {door['cost']}, tienes {available} disponibles",
        )

    await manager.announce(competition, team_code, {
        "event": "door_unlocked",
        "data": {
            "teamCode": team_code,
            "doorId": door_id,
            "newNode": target_node,
            "cost": door["cost"],
        },
    })

    won, position, podium_complete = await _register_goal_arrival(
        competition, config, team_code, target_node
    )

    progress = await db["maze_progress"].find_one(
        {"competitionId": competitionId, "teamCode": team_code}, {"_id": 0}
    )
    participation = await get_participation(competition, team_code)
    spent = progress.get("spentPoints", 0) if progress else 0
    earned = participation.get("points", 0)

    return {
        "message": "Puerta abierta",
        "newNode": target_node,
        "availablePoints": earned - spent,
        "reachedGoal": won,
        "position": position,
        "positionHidden": won and freeze_cutoff(competition) is not None,
        "gameOver": podium_complete,
    }
