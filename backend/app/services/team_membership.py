from app.database import db


async def switch_team(username: str, new_code: str) -> str | None:
    """Cambia el equipo del usuario y devuelve el anterior. El intercambio es
    atómico: dos peticiones simultáneas nunca ven el mismo equipo anterior, así
    que cada cupo se libera una sola vez. Lanza LookupError si no hay usuario."""
    before = await db["users"].find_one_and_update(
        {"username": username}, {"$set": {"teamCode": new_code}}
    )
    if before is None:
        raise LookupError(username)
    return before.get("teamCode") or None


async def release_seat(team_code: str) -> None:
    """Libera un cupo. Si era el último miembro, borra el equipo y lo retira de
    las competencias, donde un código colgante inflaría el conteo de equipos."""
    # Entre "no quedan más miembros" y el borrado puede entrar alguien: el
    # borrado es condicional y, si pierde la carrera, se reintenta el descuento.
    for _ in range(3):
        released = await db["teams"].update_one(
            {"code": team_code, "currentMembers": {"$gt": 1}},
            {"$inc": {"currentMembers": -1}},
        )
        if released.modified_count:
            return
        deleted = await db["teams"].delete_one(
            {"code": team_code, "currentMembers": {"$lte": 1}}
        )
        if deleted.deleted_count:
            await db["competition"].update_many({"teams": team_code}, {"$pull": {"teams": team_code}})
            await db["maze_progress"].delete_many({"teamCode": team_code})
            await db["participations"].delete_many({"teamCode": team_code})
            return
