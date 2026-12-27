"""Soluciones de referencia, visibles solo para quien administra.

Viven fuera del problema a propósito: /competition/private entrega el problema
entero a los participantes. `competitionId` vacío es el banco."""
import hashlib
import json
from time import monotonic

from app.database import db
from app.services.judge0 import MAX_OUTPUT_CHARS, JudgeUnavailable, run_samples
from app.services.schedule import compute_effective_status

BANK = ""
CASES_PER_BATCH = 4
# Tras este tiempo no se empieza otra tanda: la función muere a los 60 s.
START_BATCHES_FOR = 12


def _key(scope: str, problem_id: str) -> dict:
    return {"competitionId": scope, "problemId": problem_id}


async def get_solution(scope: str, problem_id: str) -> dict | None:
    return await db["reference_solutions"].find_one(_key(scope, problem_id), {"_id": 0})


async def get_solutions(scope: str) -> dict[str, dict]:
    docs = await db["reference_solutions"].find({"competitionId": scope}, {"_id": 0}).to_list(None)
    return {d["problemId"]: d for d in docs}


async def save_solution(scope: str, problem_id: str, code: str, language_id: int, verified: str | None = None) -> None:
    await db["reference_solutions"].replace_one(
        _key(scope, problem_id),
        {**_key(scope, problem_id), "code": code, "languageId": language_id, "verified": verified},
        upsert=True,
    )


async def delete_solutions(scope: str, problem_id: str | None = None) -> None:
    query = {"competitionId": scope} if problem_id is None else _key(scope, problem_id)
    await db["reference_solutions"].delete_many(query)


def fingerprint(solution: dict, problem: dict, cases: list[dict]) -> str:
    """Identifica exactamente lo que se comprobó: si algo cambia, deja de valer."""
    checked = [solution["code"], solution["languageId"], problem.get("time_limit"), problem.get("memory_limit"),
               [[c["input"], c["expected"]] for c in cases]]
    return hashlib.sha256(json.dumps(checked).encode()).hexdigest()


def is_verified(solution: dict | None, problem: dict, cases: list[dict]) -> bool:
    return bool(solution and cases) and solution.get("verified") == fingerprint(solution, problem, cases)


async def _event_running() -> bool:
    docs = db["competition"].find(
        {"status": {"$nin": ["completed", "inactive"]}},
        {"status": 1, "date": 1, "start_time": 1, "end_time": 1, "duration": 1},
    )
    return any([compute_effective_status(c) == "active" async for c in docs])


async def verify(scope: str, problem: dict, cases: list[dict], solution: dict) -> dict:
    """Ejecuta la solución contra todos los casos, por tandas. Si no alcanza el tiempo
    guarda por dónde va, y otra llamada continúa."""
    mark = fingerprint(solution, problem, cases)
    progress = solution.get("progress") or {}
    done = progress.get("passed", 0) if progress.get("mark") == mark else 0
    size = 1 if await _event_running() else CASES_PER_BATCH
    deadline = monotonic() + START_BATCHES_FOR
    failures: list[dict] = []

    async def remember(**fields) -> None:
        # Condicionado a la solución leída: pudo cambiar mientras se ejecutaba.
        await db["reference_solutions"].update_one(
            {**_key(scope, problem["id"]), "code": solution["code"], "languageId": solution["languageId"]},
            {"$set": fields},
        )

    while done < len(cases) and not failures and monotonic() < deadline:
        batch = cases[done:done + size]
        try:
            results = await run_samples(
                solution["code"], solution["languageId"], batch,
                problem.get("time_limit") or 2.0, problem.get("memory_limit") or 256, concurrency=size,
            )
        except JudgeUnavailable:
            await remember(progress={"mark": mark, "passed": done}, verified=None)
            return {"status": "judge_unavailable", "passed": done, "total": len(cases), "failures": []}
        for number, (case, (verdict, output)) in enumerate(zip(batch, results), done + 1):
            if not verdict.passed:
                failures.append({
                    "case": number, "reason": verdict.kind, "input": case["input"][:MAX_OUTPUT_CHARS],
                    "expected": case["expected"][:MAX_OUTPUT_CHARS], "actual": output,
                    "truncated": max(len(case["input"]), len(case["expected"]), len(output)) >= MAX_OUTPUT_CHARS,
                    # El detalle del compilador o de la excepción; los demás motivos se explican solos.
                    "detail": verdict.message if verdict.kind in ("compile", "runtime") else "",
                })
        if not failures:
            done += len(batch)

    complete = done == len(cases)
    await remember(verified=mark if complete else None, progress=None if complete else {"mark": mark, "passed": done})
    status = "failed" if failures else "verified" if complete else "incomplete"
    return {"status": status, "passed": done, "total": len(cases), "failures": failures}
