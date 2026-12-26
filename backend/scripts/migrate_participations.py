"""Reparte los puntos globales de cada equipo entre sus competencias.

Antes, `teams.points` y `teams.submissions` acumulaban todo sin decir de qué
competencia venía. Cada envío se asigna a la competencia que contiene ese
problema y en la que el equipo está inscrito. Si hay varias o ninguna, no se
escribe: se lista para decidirlo con --asignar.

No borra los campos antiguos, y se puede repetir sin duplicar puntos.
Al aplicar, antes copia las colecciones de origen a `backup_participations_*`.
Ejecutar sin competencias activas. Desde backend/, o con el workflow
`backend-migrate-participations.yml`:

    python scripts/migrate_participations.py                # solo muestra
    python scripts/migrate_participations.py --aplicar
    python scripts/migrate_participations.py --aplicar --asignar EQUIPO:problema:competencia
"""
import argparse
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import db, ensure_indexes  # noqa: E402
from app.services.participations import record_solution  # noqa: E402


BACKUP_PREFIX = "backup_participations_"


async def backup() -> list[str]:
    """Copia lo que la migración lee. Una copia anterior nunca se pisa."""
    existing = await db.list_collection_names()
    created = []
    for name in ("teams", "competition", "maze_progress"):
        if name in existing and BACKUP_PREFIX + name not in existing:
            await db[name].aggregate([{"$out": BACKUP_PREFIX + name}]).to_list(None)
            created.append(BACKUP_PREFIX + name)
    return created


async def migrate(apply: bool = False, assign: dict[tuple[str, str], str] | None = None) -> dict:
    assign = assign or {}
    competitions = await db["competition"].find({}, {"id": 1, "teams": 1, "problems.id": 1}).to_list(None)
    known = {c["id"] for c in competitions}
    if unknown := set(assign.values()) - known:
        raise ValueError(f"Competencias inexistentes: {', '.join(sorted(unknown))}")

    plan, unresolved = [], []
    async for team in db["teams"].find({"submissions.0": {"$exists": True}}):
        code = team["code"]
        for sub in team["submissions"]:
            candidates = [
                c["id"] for c in competitions
                if code in (c.get("teams") or [])
                and any(p.get("id") == sub["problem"] for p in c.get("problems") or [])
            ]
            chosen = assign.get((code, sub["problem"]))
            if chosen is None and len(candidates) == 1:
                chosen = candidates[0]
            if chosen:
                plan.append((chosen, code, sub))
            else:
                unresolved.append((code, sub["problem"], candidates))

    written = 0
    if apply:
        await ensure_indexes()
        for competition_id, code, sub in plan:
            written += await record_solution(competition_id, code, sub)

    # Con puntos separados, un equipo pudo haber gastado puntos de otro evento.
    earned: dict[tuple[str, str], int] = {}
    for competition_id, code, sub in plan:
        earned[competition_id, code] = earned.get((competition_id, code), 0) + sub.get("points", 0)
    # Al repetir la migración ya puede haber puntos nuevos: se usa el mayor.
    async for p in db["participations"].find({}):
        key = p["competitionId"], p["teamCode"]
        earned[key] = max(earned.get(key, 0), p["points"])
    overspent = [
        (p["competitionId"], p["teamCode"], p["spentPoints"], earned.get((p["competitionId"], p["teamCode"]), 0))
        async for p in db["maze_progress"].find({"spentPoints": {"$gt": 0}})
        if p["spentPoints"] > earned.get((p["competitionId"], p["teamCode"]), 0)
    ]
    return {"plan": plan, "unresolved": unresolved, "written": written, "overspent": overspent}


def _parse_assign(value: str) -> tuple[tuple[str, str], str]:
    parts = value.split(":")
    if len(parts) != 3 or not all(parts):
        raise argparse.ArgumentTypeError("usa EQUIPO:problema:competencia")
    return (parts[0], parts[1]), parts[2]


async def main() -> None:
    parser = argparse.ArgumentParser(description="Separa los puntos por competencia.")
    parser.add_argument("--aplicar", action="store_true", help="escribe los cambios")
    parser.add_argument("--asignar", action="append", type=_parse_assign, default=[], metavar="EQUIPO:problema:competencia")
    parser.add_argument("--ocultar-codigos", action="store_true", help="muestra nombres de equipo: el código es una invitación")
    args = parser.parse_args()

    names = {t["code"]: t.get("teamName", "?") async for t in db["teams"].find({}, {"code": 1, "teamName": 1})}
    label = (lambda code: names.get(code, "equipo eliminado")) if args.ocultar_codigos else (lambda code: code)
    if args.aplicar:
        print(f"Respaldo: {', '.join(await backup()) or 'ya existía'}")
    result = await migrate(args.aplicar, dict(args.asignar))
    for competition_id, code, sub in result["plan"]:
        print(f"  {label(code)}  {sub['problem']}  +{sub.get('points', 0)}  -> {competition_id}")
    for code, problem, candidates in result["unresolved"]:
        print(f"  SIN ASIGNAR  {label(code)}  {problem}  candidatas: {', '.join(candidates) or 'ninguna'}")
    for competition_id, code, spent, earned in result["overspent"]:
        print(f"  SALDO NEGATIVO  {label(code)} en {competition_id}: gastó {spent} y ganó {earned}")
    print(f"\n{len(result['plan'])} asignados, {len(result['unresolved'])} sin asignar. "
          + (f"Escritos: {result['written']}." if args.aplicar else "Simulación: no se escribió nada."))


if __name__ == "__main__":
    asyncio.run(main())
