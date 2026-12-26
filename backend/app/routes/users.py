import logging
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel, Field
from bson import ObjectId
from bson.errors import InvalidId
from pymongo.errors import DuplicateKeyError, PyMongoError
from app.database import db
from app.models_entity.users import User, RegisterRequest
from app.models_entity.general import Token
from app.routes.auth import (get_current_user, get_password_hash_async, verify_password_async, create_access_token, require_admin)
from app.limiter import limiter
from app.services.competition_lifecycle import sync_competition_status
from app.services.team_membership import release_seat, switch_team

logger = logging.getLogger(__name__)

router = APIRouter()


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


@router.post("/register", response_model=Token)
@limiter.limit("600/10 minutes")
async def register_user(request: Request, user: RegisterRequest):
    try:
        if await db["users"].find_one({"$or": [{"email": user.email}, {"username": user.username}]}):
            raise HTTPException(status_code=400, detail="Email o nombre de usuario ya registrado")

        new_user = User.model_validate({
            "email": user.email,
            "username": user.username,
            "password": await get_password_hash_async(user.password)
        }, strict=False)

        result = await db["users"].insert_one(new_user.dict())
        user_id = str(result.inserted_id)

        token = create_access_token({"sub": user.email, "id": user_id})
        return {"access_token": token, "token_type": "bearer"}

    except DuplicateKeyError:
        raise HTTPException(status_code=400, detail="Email o nombre de usuario ya registrado")
    except PyMongoError:
        logger.exception("Error de base de datos al registrar usuario")
        raise HTTPException(status_code=500, detail="Error interno del servidor")


@router.get("/me")
async def get_my_info(current_user: dict = Depends(get_current_user)):
    current_user.pop("password", None)
    current_user["id"] = current_user["_id"]
    current_user.pop("_id", None)
    return current_user


@router.put("/change-password")
async def change_password(
    body: ChangePasswordRequest,
    current_user: dict = Depends(get_current_user),
):
    if not await verify_password_async(body.current_password, current_user.get("password", "")):
        raise HTTPException(status_code=400, detail="Contraseña actual incorrecta")
    await db["users"].update_one(
        {"_id": ObjectId(current_user["_id"])},
        {"$set": {"password": await get_password_hash_async(body.new_password)}},
    )
    return {"message": "Contraseña actualizada"}


class MoveUserRequest(BaseModel):
    teamCode: str = ""  # vacío = dejarlo sin equipo


@router.put("/admin/{user_id}/team")
async def admin_move_user(user_id: str, body: MoveUserRequest, _admin: dict = Depends(require_admin)):
    """Cambia a un usuario de equipo aunque haya una competencia en curso (p.ej. si
    alguien falta el día del evento). El cupo del equipo sí se respeta."""
    try:
        user = await db["users"].find_one({"_id": ObjectId(user_id)})
    except InvalidId:
        user = None
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if (user.get("teamCode") or "") == body.teamCode:
        raise HTTPException(status_code=400, detail="El usuario ya está en ese equipo")

    if body.teamCode:
        seat = await db["teams"].update_one(
            {"code": body.teamCode, "$expr": {"$lt": ["$currentMembers", "$maxMembers"]}},
            {"$inc": {"currentMembers": 1}},
        )
        if not seat.modified_count:
            raise HTTPException(status_code=400, detail="El equipo no existe o ya está completo")
    previous = await switch_team(user["username"], body.teamCode)
    if previous:
        await release_seat(previous)
    return {"message": "Usuario actualizado", "teamCode": body.teamCode}


@router.get("/admin/stats")
async def admin_stats(_admin: dict = Depends(require_admin)):
    users_cursor = db["users"].find({}, {"password": 0})
    users_list = []
    async for u in users_cursor:
        u["id"] = str(u.pop("_id"))
        users_list.append(u)

    # Cuenta real de miembros por equipo (query de la fuente de verdad —
    # `users.teamCode` — en vez de confiar en el contador `currentMembers`,
    # que puede desincronizarse y dejar equipos huérfanos con 0 usuarios reales
    # pero un contador que no lo refleja).
    member_counts: dict[str, int] = {}
    async for row in db["users"].aggregate([
        {"$match": {"teamCode": {"$nin": [None, ""]}}},
        {"$group": {"_id": "$teamCode", "count": {"$sum": 1}}},
    ]):
        member_counts[row["_id"]] = row["count"]

    # Suma de todas sus competencias: solo informativa, ningún marcador la usa.
    total_points: dict[str, int] = {}
    async for row in db["participations"].aggregate([
        {"$group": {"_id": "$teamCode", "points": {"$sum": "$points"}}},
    ]):
        total_points[row["_id"]] = row["points"]

    teams_cursor = db["teams"].find({})
    teams_list = []
    async for t in teams_cursor:
        t["id"] = str(t.pop("_id"))
        t["currentMembers"] = member_counts.get(t.get("code"), 0)
        t["points"] = total_points.get(t.get("code"), 0)
        t.pop("submissions", None)
        teams_list.append(t)

    competitions_cursor = db["competition"].find({})
    competitions_list = []
    async for c in competitions_cursor:
        c.pop("_id", None)
        c = await sync_competition_status(c)
        competitions_list.append(c)

    return {
        "users": users_list,
        "teams": teams_list,
        "competitions": competitions_list,
    }
