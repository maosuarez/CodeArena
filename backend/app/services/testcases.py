"""Casos de prueba. El banco los guarda en `testcases`; cada competencia tiene su
propia copia en `competition_testcases`, así que editar o borrar un problema del
banco no afecta a ningún evento."""
from app.database import db


async def bank_cases(problem_id: str) -> list[dict]:
    doc = await db["testcases"].find_one({"problemId": problem_id})
    return doc.get("cases", []) if doc else []


async def competition_cases(competition_id: str, problem_id: str) -> list[dict]:
    doc = await db["competition_testcases"].find_one({"competitionId": competition_id, "problemId": problem_id})
    # Las competencias creadas antes de tener copia propia usan la del banco.
    return doc["cases"] if doc else await bank_cases(problem_id)


MAX_SAMPLES = 3


def split_cases(cases: list[dict]) -> tuple[list[dict], list[dict]]:
    """(visibles, ocultos). Sin ninguno marcado, el visible es el primero."""
    chosen = [i for i, c in enumerate(cases) if c.get("sample")][:MAX_SAMPLES] or [0]
    return [cases[i] for i in chosen if i < len(cases)], [c for i, c in enumerate(cases) if i not in chosen]


async def save_competition_cases(competition_id: str, problem_id: str, cases: list[dict]) -> None:
    key = {"competitionId": competition_id, "problemId": problem_id}
    await db["competition_testcases"].replace_one(key, {**key, "cases": cases}, upsert=True)


async def snapshot_cases(problem_id: str | None = None) -> int:
    """Copia los casos del banco a las competencias que aún no tienen copia (todas,
    o solo las que usan `problem_id`). Idempotente: nunca pisa una copia."""
    query = {"problems.id": problem_id} if problem_id else {}
    created = 0
    async for comp in db["competition"].find(query, {"id": 1, "problems.id": 1}):
        for pid in {p["id"] for p in comp.get("problems") or [] if p.get("id")}:
            if problem_id and pid != problem_id:
                continue
            cases = await bank_cases(pid)
            if not cases:
                continue
            key = {"competitionId": comp["id"], "problemId": pid}
            result = await db["competition_testcases"].update_one(
                key, {"$setOnInsert": {**key, "cases": cases}}, upsert=True
            )
            created += result.upserted_id is not None
    return created
