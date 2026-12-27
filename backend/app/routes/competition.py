import os
import logging
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Body, status
from pydantic import BaseModel
from app.models_entity.competition import Competition, RequestCompetition, CompetitionUpdate, TestCase
from app.database import db
import uuid

from app.routes.auth import get_current_user, require_player, require_admin
from app.services.attempts import failures_before, failures_by_problem, finish_attempt, start_attempt
from app.services.websocket_manager import manager
from app.services.judge0 import JudgeUnavailable, judge_submission, run_samples
from app.services.competition_lifecycle import finalize_competition, reopened_fields, sync_competition_status
from app.services.participations import (
    as_of,
    award_solution,
    ensure_participation,
    get_participation,
    get_participations,
    rank_key,
)
from app.services.podium import final_place, podium_details
from app.services.public_view import (
    competition_without_codes,
    problem_summary,
    public_competition,
    public_team_id,
)
from app.services.schedule import DEFAULT_FREEZE_MINUTES, compute_effective_status, end_of, freeze_cutoff, start_of
from app.services.scoring import base_points, fail_penalty, problem_points
from app.services.problem_opens import record_open, seconds_since_open
from app.services.testcases import competition_cases, save_competition_cases, split_cases

logger = logging.getLogger(__name__)

MAX_SOURCE_CODE_BYTES = 65536  # 64 KB


router = APIRouter()


class SubmissionRequest(BaseModel):
    source_code: str
    language_id: int


async def _resolve_bank_problems(bank_ids: list[str]) -> list[dict]:
    """Fetch problems referenced by id from the shared problem bank, preserving order."""
    if not bank_ids:
        return []
    bank_docs = await db["problems"].find({"id": {"$in": bank_ids}}, {"_id": 0}).to_list(length=len(bank_ids))
    bank_by_id = {d["id"]: d for d in bank_docs}
    missing = [bid for bid in bank_ids if bid not in bank_by_id]
    if missing:
        raise HTTPException(status_code=400, detail=f"Problemas no encontrados en el banco: {', '.join(missing)}")
    return [bank_by_id[bid] for bid in bank_ids]


async def _require_cases(competition_id: str, problems: list[dict], given: dict[str, list]) -> dict[str, list]:
    """Casos de prueba de cada problema: los recibidos, los que la competencia ya
    tenía o los del banco. Falla si alguno se queda sin casos."""
    cases = {
        p["id"]: given.get(p["id"]) or await competition_cases(competition_id, p["id"]) for p in problems
    }
    empty = [p.get("title") or p["id"] for p in problems if not cases[p["id"]]]
    if empty:
        raise HTTPException(status_code=400, detail=f"Faltan casos de prueba en: {', '.join(empty)}")
    return cases


def _check_freeze(competition: dict) -> None:
    start, end, minutes = start_of(competition), end_of(competition), competition.get("freezeMinutes") or 0
    if start and end and end <= start:
        raise HTTPException(status_code=400, detail="La hora de fin debe ser posterior a la de inicio")
    if start and end and minutes and timedelta(minutes=minutes) >= end - start:
        raise HTTPException(
            status_code=400, detail="El congelamiento del ranking debe ser más corto que la competencia"
        )


@router.post("/create")
async def create_competition(req: RequestCompetition, _user: dict = Depends(require_admin)):
    return await store_competition(req, str(uuid.uuid4()))


async def store_competition(req: RequestCompetition, competition_id: str) -> dict:
    # Validación de campos obligatorios
    required_fields = ["title", "date", "status"]
    missing = [field for field in required_fields if not getattr(req, field, None)]
    if missing:
        raise HTTPException(status_code=400, detail=f"Faltan campos: {', '.join(missing)}")

    dict_req = req.dict()
    dict_req['id'] = competition_id

    # Problemas inline: separar testCases (se persisten aparte) y asegurar id
    # (Problem.id es obligatorio; ProblemCreate.id es opcional).
    inline_test_cases: dict[str, list] = {}
    for orig, p in zip(req.problems, dict_req.get("problems", [])):
        test_cases = p.pop("testCases", None)
        if not p.get("id"):
            p["id"] = str(uuid.uuid4())
        if orig.testCases:
            inline_test_cases[p["id"]] = [tc.dict() for tc in orig.testCases]

    # Problemas referenciados del banco (`problem_ids`): sus test cases ya viven
    # en la colección `testcases` bajo el mismo id; abajo se copian.
    bank_ids = dict_req.pop("problem_ids", []) or []
    bank_problems = await _resolve_bank_problems(bank_ids)

    dict_req["problems"] = bank_problems + dict_req.get("problems", [])
    cases = await _require_cases(dict_req["id"], dict_req["problems"], inline_test_cases)

    # Se congela por defecto, salvo que la competencia sea demasiado corta.
    if dict_req.get("freezeMinutes") is None:
        start, end = start_of(dict_req), end_of(dict_req)
        long_enough = start and end and end - start > timedelta(minutes=DEFAULT_FREEZE_MINUTES)
        dict_req["freezeMinutes"] = DEFAULT_FREEZE_MINUTES if long_enough else 0
    _check_freeze(dict_req)

    # Validar y transformar el modelo
    try:
        comp = Competition.model_validate(dict_req, strict=False)
    except Exception:
        logger.exception("Error validando el modelo Competition")
        raise HTTPException(status_code=500, detail="Error interno del servidor")


    # Verificar si ya existe una competición con ese título
    existing = await db["competition"].find_one({"id": comp.id})
    if existing:
        raise HTTPException(status_code=409, detail="Ya existe una competición")

    # Serializar para MongoDB
    comp_doc = comp.model_dump(mode="json")
    for problem in comp_doc.get("problems", []):
        if not problem.get("id"):
            problem["id"] = str(uuid.uuid4())

    # Los casos van en una colección aparte (nunca se exponen al participante) y
    # antes que la competencia, para que nunca exista una sin ellos.
    for prob_id, problem_cases in cases.items():
        await save_competition_cases(comp_doc["id"], prob_id, problem_cases)

    # Insertar en la base de datos
    try:
        await db["competition"].insert_one(comp_doc)
    except Exception:
        logger.exception("Error al guardar la competición en la base de datos")
        raise HTTPException(status_code=500, detail="Error interno del servidor")

    return {
        "message": "Competición creada exitosamente",
        "id": comp_doc["id"],
        "title": comp.title,
        "status": comp.status
    }


@router.get("/all")
async def get_all_competitions():
    try:
        raw_comps = await db["competition"].find().sort("_id", -1).to_list(length=100)

        competitions = []
        for comp in raw_comps:
            comp.pop("_id")

            # Convertir fechas a datetime si están como string
            if "date" in comp and isinstance(comp["date"], str):
                try:
                    comp["date"] = datetime.fromisoformat(comp["date"])
                except Exception:
                    pass  # Si falla, se deja como está

            # Si hay fechas anidadas, como en problems
            if "problems" in comp:
                for p in comp["problems"]:
                    if "_id" in p:
                        p["id"] = str(p.pop("_id"))

            comp = await sync_competition_status(comp)
            competitions.append(public_competition(comp))

        return {"list": competitions}

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Error al obtener competiciones")
        raise HTTPException(status_code=500, detail="Error interno del servidor")


@router.post("/join")
async def join_team_to_competition(
    teamCode: str = Body(...),
    competitionId: str = Body(...),
    user: dict = Depends(require_player),
):
    # Autorización: solo puedes inscribir tu propio equipo.
    if user.get("teamCode") != teamCode:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo puedes inscribir el equipo al que perteneces",
        )

    competition = await db["competition"].find_one({'id': competitionId})
    if not competition:
        raise HTTPException(status_code=404, detail="Competición no encontrada")
    competition = await sync_competition_status(competition)
    if competition["status"] == "completed":
        raise HTTPException(status_code=400, detail="La competencia ya terminó: no admite más inscripciones")
    if competition["status"] == "inactive":
        raise HTTPException(status_code=400, detail="La competencia no está disponible para inscripciones")

    if not await db["teams"].find_one({"code": teamCode}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Equipo no encontrado")
    max_size = competition.get("maxTeamSize")
    size = await db["users"].count_documents({"teamCode": teamCode})
    if max_size and size > max_size:
        raise HTTPException(
            status_code=400,
            detail=f"Tu equipo tiene {size} integrantes y esta competencia admite máximo {max_size}",
        )

    try:
        result = await db["competition"].update_one(
            {"id": competitionId, "teams": {"$ne": teamCode}},
            {"$addToSet": {"teams": teamCode}}
        )
    except Exception:
        logger.exception("Error al actualizar equipos en la competición")
        raise HTTPException(status_code=500, detail="Error interno del servidor")

    if result.modified_count == 0:
        raise HTTPException(status_code=400, detail="El equipo ya está registrado en esta competencia")

    await ensure_participation(competitionId, teamCode)
    competition_updated = await db["competition"].find_one({"id": competitionId})

    # Avisa al resto del equipo (vía su propio topic) que ya quedaron inscritos,
    # para que la UI se actualice sola y nadie intente unirse de nuevo sin querer.
    await manager.broadcast_team(teamCode, {
        "event": "team_joined_competition",
        "data": {"competitionId": competitionId, "teamCode": teamCode},
    })

    return {
        "message": "Equipo registrado exitosamente",
        "competitionId": competitionId,
        "teamCode": teamCode,
        "teamId": public_team_id(teamCode),
        "totalTeams": len(competition_updated.get("teams", []))
    }

class CheerRequest(BaseModel):
    message: str

@router.post("/{competitionId}/cheer")
async def cheer_team(
    competitionId: str,
    req: CheerRequest,
    user: dict = Depends(get_current_user),
):
    team_code = user.get("teamCode")
    if not team_code:
        raise HTTPException(status_code=400, detail="Usuario sin equipo asignado")

    message = req.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="El mensaje no puede estar vacío")
    if len(message) > 200:
        raise HTTPException(status_code=400, detail="El mensaje es demasiado largo")

    if not await db["competition"].find_one({"id": competitionId, "teams": team_code}, {"_id": 1}):
        raise HTTPException(status_code=403, detail="Tu equipo no está inscrito en esta competencia")

    await manager.broadcast(competitionId, {
        "event": "cheer",
        "data": {
            "teamCode": team_code,
            "member": user.get("username"),
            "message": message,
        },
    })
    return {"message": "Ánimo enviado"}


@router.post("/{competitionId}/problems/{problemId}/open", status_code=204)
async def open_problem(competitionId: str, problemId: str, user: dict = Depends(get_current_user)):
    """El navegador avisa al abrir un enunciado. Ver services/problem_opens.py."""
    competition = await db["competition"].find_one({
        "id": competitionId, "problems.id": problemId, "teams": user.get("teamCode") or "",
    }, {"_id": 0, "problems": 0})
    if not competition:
        raise HTTPException(status_code=403, detail="Tu equipo no está inscrito en esta competencia")
    if compute_effective_status(competition) == "active":
        await record_open(competitionId, problemId, user["username"])


async def _problem_for_player(competition_id: str, problem_id: str, user: dict) -> tuple[dict, dict]:
    """(competencia, problema) si el usuario ya puede ver el enunciado."""
    competition = await db["competition"].find_one({"id": competition_id}, {"_id": 0})
    problem = next((p for p in (competition or {}).get("problems") or [] if p.get("id") == problem_id), None)
    if not problem:
        raise HTTPException(status_code=404, detail="Problema no encontrado en la competencia")
    if not user.get("is_admin"):
        if (user.get("teamCode") or None) not in (competition.get("teams") or []):
            raise HTTPException(status_code=403, detail="Tu equipo no está inscrito en esta competencia")
        if compute_effective_status(competition) in ("upcoming", "inactive"):
            raise HTTPException(status_code=403, detail="La competencia aún no ha comenzado")
    return competition, problem


@router.get("/{competitionId}/problems/{problemId}/samples")
async def get_samples(competitionId: str, problemId: str, user: dict = Depends(get_current_user)):
    """Casos visibles de un problema. Los ocultos solo se informan por cantidad."""
    await _problem_for_player(competitionId, problemId, user)
    samples, hidden = split_cases(await competition_cases(competitionId, problemId))
    return {"samples": [{"input": c["input"], "expected": c["expected"]} for c in samples], "hidden": len(hidden)}


@router.post("/{competitionId}/problems/{problemId}/run")
async def run_problem_samples(
    competitionId: str, problemId: str, req: SubmissionRequest, user: dict = Depends(get_current_user),
):
    """Prueba el código con los casos visibles. No es un envío: no puntúa, no
    penaliza y no queda como intento (uno en curso retrasaría el cierre)."""
    competition, problem = await _problem_for_player(competitionId, problemId, user)
    if not user.get("is_admin") and compute_effective_status(competition) != "active":
        raise HTTPException(status_code=400, detail="La competencia no está en curso")
    if not req.source_code.strip():
        raise HTTPException(status_code=400, detail="Escribe tu solución antes de probarla")
    if len(req.source_code.encode("utf-8")) > MAX_SOURCE_CODE_BYTES:
        raise HTTPException(status_code=400, detail="El código fuente excede el tamaño máximo permitido")
    if req.language_id not in problem.get("language_ids", [req.language_id]):
        raise HTTPException(status_code=400, detail="Lenguaje no permitido para este problema")

    samples, _ = split_cases(await competition_cases(competitionId, problemId))
    if not samples:
        raise HTTPException(status_code=400, detail="Este problema no tiene casos de ejemplo")
    try:
        results = await run_samples(
            req.source_code, req.language_id, samples, problem.get("time_limit", 2.0), problem.get("memory_limit", 256),
        )
    except JudgeUnavailable as exc:
        logger.error("Juez no disponible al probar (competencia=%s, problema=%s): %s", competitionId, problemId, exc)
        raise HTTPException(status_code=503, detail="El juez no está disponible en este momento. Inténtalo de nuevo.")
    return {"results": [
        {"passed": verdict.passed, "kind": verdict.kind, "message": verdict.message, "output": output}
        for verdict, output in results
    ]}


@router.get("/problem-stats")
async def get_problem_stats():
    pipeline = [
        {"$unwind": "$problems"},
        {"$group": {"_id": "$problems.difficulty", "count": {"$sum": 1}}}
    ]
    results = await db["competition"].aggregate(pipeline).to_list(None)
    stats = {r["_id"]: r["count"] for r in results}
    return {"easy": stats.get("easy", 0), "medium": stats.get("medium", 0), "hard": stats.get("hard", 0)}


@router.get("/{competitionId}")
async def get_competition_by_id(competitionId: str):
    competition = await db["competition"].find_one({"id": competitionId})
    if not competition:
        raise HTTPException(status_code=404, detail="Competición no encontrada")

    # Opcional: eliminar '_id' si no quieres exponerlo
    competition.pop("_id", None)

    # Asegurar que 'date' esté como datetime
    if "date" in competition and isinstance(competition["date"], str):
        try:
            competition["date"] = datetime.fromisoformat(competition["date"])
        except Exception:
            pass  # Si ya es datetime o falla la conversión, se deja como está

    competition = await sync_competition_status(competition)
    return {"competition": public_competition(competition)}

@router.get("/private/{competitionId}")
async def get_competition_private(
    competitionId: str,
    user: dict = Depends(get_current_user)
):
    # 🔍 Validación de competencia
    competition = await db["competition"].find_one({"id": competitionId})
    if not competition:
        raise HTTPException(status_code=404, detail="Competición no encontrada")

    competition.pop("_id", None)

    # 🗓️ Parseo robusto de fecha
    if isinstance(competition.get("date"), str):
        try:
            competition["date"] = datetime.fromisoformat(competition["date"])
        except ValueError:
            competition["date"] = None  # fallback explícito

    competition = await sync_competition_status(competition)

    # 🔒 La competencia aún no inició: no enviar el contenido de los problemas
    # (statement / hidden_instructions), solo lo necesario para listarlos. Si no
    # se hiciera aquí, el enunciado ya viajaría en este payload aunque el
    # frontend bloquee el diálogo — dando ventaja a quien mire la network tab.
    # Quien no está inscrito tampoco los recibe.
    team_code = user.get("teamCode")
    enrolled = bool(team_code) and team_code in (competition.get("teams") or [])
    if not user.get("is_admin", False) and (
        competition.get("status") in ("upcoming", "inactive") or not enrolled
    ):
        competition["problems"] = [problem_summary(p) for p in competition.get("problems", [])]

    team_data: Optional[dict] = None
    participations = await get_participations(competition)
    cutoff = freeze_cutoff(competition)

    # 🧠 Validación de equipo del usuario
    if team_code:
        team = await db["teams"].find_one({"code": team_code})
        if team:
            team.pop("_id", None)

            # 👥 Miembros del equipo
            members_cursor = db["users"].find({"teamCode": team_code}, {"username": 1})
            members = [
                {
                    "id": str(member.get("_id")),
                    "username": member.get("username"),
                }
                async for member in members_cursor
            ]

            my_participation = participations.get(team_code, {})

            # 📊 Mismo orden que el ranking; empata solo quien iguala puntos y tiempo.
            # Con el ranking congelado la posición real no se muestra.
            roster = competition.get("teams") or []
            position = None
            if cutoff is None and enrolled:
                mine = rank_key(my_participation)
                position = 1 + sum(rank_key(participations.get(code, {})) < mine for code in roster)

            # 🎯 Valor de cada problema para este equipo
            failures = await failures_by_problem(competitionId, team_code)
            solved = {s["problem"] for s in my_participation.get("submissions", [])}
            solved_by = Counter(
                s["problem"]
                for code, p in participations.items() if code != team_code
                for s in as_of(p, competition, cutoff).get("submissions", [])
            )
            for problem in competition.get("problems") or []:
                failed = failures.get(problem["id"], 0)
                problem["value"] = {
                    "base": base_points(competition, problem.get("difficulty")),
                    "current": problem_points(
                        competition, problem.get("difficulty"), solved_by[problem["id"]], failed
                    ),
                    "solvedBy": solved_by[problem["id"]],
                    "failures": failed,
                    "failPenalty": fail_penalty(competition),
                    "solved": problem["id"] in solved,
                }

            # 📦 Datos del equipo
            team_data = {
                "team": {
                    "code": team.get("code"),
                    "teamId": public_team_id(team_code),
                    "name": team.get("teamName"),
                    "members": members,
                    "submissions": my_participation.get("submissions", []),
                    "points": my_participation.get("points", 0),
                    "ranking": position,
                    "totalTeams": len(roster),
                    'avatar': team.get('avatar', ''),
                    # Solo con el resultado publicado.
                    "finalPlace": final_place(competition, participations, team_code)
                    if enrolled and competition.get("winner") and cutoff is None else None,
                }
            }

    # 📤 Respuesta final: hidden_instructions viaja intencionalmente al cliente —
    # es el señuelo anti-copia (se inyecta invisible en el enunciado para
    # envenenar silenciosamente cualquier copy-paste a un asistente de IA).
    shown = competition_without_codes(competition)
    shown["podium"] = await podium_details(shown.get("podium") or [], competition, participations, cutoff)
    return {
        "competition": shown,
        "team": team_data,
        "enrolled": enrolled,
    }


class SubmissionRequestFallback(BaseModel):
    source_code: Optional[str] = None
    language_id: Optional[int] = None
    validation_code: Optional[str] = None

@router.post("/submission/{competitionId}/{problemId}")
async def create_submission(
    competitionId: str,
    problemId: str,
    req: SubmissionRequestFallback = Body(...),
    user: dict = Depends(get_current_user)
):
    judge_key = os.getenv("JUDGE0_API_KEY", "")
    fallback_code = os.getenv("VALIDATION_CODE", "")

    if judge_key:
        # Judge0 mode: validate via actual code execution
        if not req.source_code or not req.language_id:
            raise HTTPException(status_code=400, detail="Se requieren source_code y language_id")
        if len(req.source_code.encode("utf-8")) > MAX_SOURCE_CODE_BYTES:
            raise HTTPException(status_code=400, detail="El código fuente excede el tamaño máximo permitido")
    elif fallback_code:
        # Fallback mode: simple validation code
        if req.validation_code != fallback_code:
            raise HTTPException(status_code=403, detail="Código de validación incorrecto")
    else:
        raise HTTPException(status_code=500, detail="El servidor no tiene JUDGE0_API_KEY ni VALIDATION_CODE configurados")

    try:
        # Validar usuario autenticado
        username = user.get("username")
        if not username:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario no autenticado")

        # Buscar competencia
        competition = await db["competition"].find_one({"id": competitionId})
        if not competition:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competencia no encontrada")
        # Si el tiempo ya venció, ciérrala con el líder en puntos como ganador
        # antes de evaluar si puede recibir este envío.
        competition = await sync_competition_status(competition)

        # Validar problema dentro de la competencia
        problem_data = next((p for p in competition.get('problems', []) if str(p.get('id', '')) == problemId), None)
        if not problem_data:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Problema no encontrado en la competencia")

        # Validar lenguaje permitido para este problema (Fix HIGH-4)
        if judge_key and req.language_id is not None:
            allowed_languages = problem_data.get("language_ids", list(range(1, 200)))
            if req.language_id not in allowed_languages:
                raise HTTPException(status_code=400, detail="Lenguaje no permitido para este problema")

        now = datetime.now(timezone.utc)
        start_time, end_time = start_of(competition), end_of(competition)
        if not start_time or not end_time:
            raise HTTPException(status_code=400, detail="La competencia no tiene fechas válidas")
        elapsed_seconds = int((now - start_time).total_seconds())

        # Verificar que la competencia haya comenzado
        if now < start_time:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La competencia aún no ha comenzado"
            )

        # Verificar que no haya terminado el tiempo
        if now > end_time:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El tiempo de la competencia ha terminado"
            )

        # Terminada antes de hora (podio del laberinto completo) u oculta
        if competition.get("status") != "active":
            raise HTTPException(status_code=400, detail="La competencia no está en curso")

        # Buscar usuario y equipo
        user_data = await db["users"].find_one({"username": username})
        if not user_data:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado")

        team_code = user_data.get("teamCode")
        if not team_code:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Usuario no tiene equipo asignado")

        team = await db["teams"].find_one({"code": team_code})
        if not team:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipo no encontrado")

        # Verificar que el equipo esté inscrito en esta competencia
        competition_teams = competition.get("teams", [])
        if team_code not in competition_teams:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tu equipo no está inscrito en esta competencia"
            )

        # Verificar doble submission
        participation = await get_participation(competition, team_code)
        existing_submissions = participation.get("submissions", [])
        already_solved = any(str(s.get("problem", "")) == problemId for s in existing_submissions)
        if already_solved:
            raise HTTPException(status_code=400, detail="Este problema ya fue validado por tu equipo")

    except HTTPException:
        raise
    except Exception:
        logger.exception("Error inesperado en create_submission")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Error interno del servidor")

    # Desde aquí el envío consta como recibido: el cierre espera a que termine.
    attempt_id = await start_attempt(
        competitionId, problemId, team_code, username, req.source_code, req.language_id, now
    )
    try:
        if judge_key:
            # Los visibles van primero: así su número coincide con el que ve el equipo.
            samples, hidden = split_cases(await competition_cases(competitionId, problemId))
            verdict = await judge_submission(
                source_code=req.source_code,
                language_id=req.language_id,
                test_cases=samples + hidden,
                time_limit=problem_data.get("time_limit", 2.0),
                memory_limit=problem_data.get("memory_limit", 256),
            )
            if not verdict.passed:
                penalized = verdict.penalized(len(samples))
                await finish_attempt(attempt_id, verdict.kind, penalized)
                raise HTTPException(
                    status_code=400, detail=f"{verdict.message}{_penalty_note(competition, penalized)}"
                )
        failures = await failures_before(competitionId, problemId, team_code, now)
        solve_time = await seconds_since_open(competitionId, problemId, username, now)
        submission = await award_solution(
            competition, team_code, problem_data, time=elapsed_seconds, member=username, failures=failures,
            solve_time=solve_time,
        )
        await finish_attempt(attempt_id, "accepted")
    except HTTPException:
        raise
    except JudgeUnavailable as exc:
        logger.error("Juez no disponible (competencia=%s, problema=%s): %s", competitionId, problemId, exc)
        await finish_attempt(attempt_id, "judge_error")
        raise HTTPException(
            status_code=503,
            detail="El juez no está disponible en este momento. Tu envío no cuenta como fallo: inténtalo de nuevo.",
        )
    except Exception:
        logger.exception("Error al evaluar o puntuar el envío")
        await finish_attempt(attempt_id, "server_error")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Error interno del servidor")

    if submission is None:
        raise HTTPException(status_code=400, detail="Este problema ya fue validado por tu equipo")

    # Ranking en tiempo real. Los campos coinciden 1:1 con el envío guardado para
    # que no haya diferencia entre lo que llega en vivo y lo que se ve al recargar.
    await manager.announce(competition, team_code, {
        "event": "new_submission",
        "data": {**submission, "teamCode": team_code},
    })

    return {"submission": submission}


def _penalty_note(competition: dict, penalized: bool) -> str:
    penalty = fail_penalty(competition)
    if not penalty:
        return ""
    if penalized:
        return f"\n\nEste intento resta {penalty:g} puntos a este problema si lo resuelves."
    return "\n\nEste intento no penaliza."


@router.post("/{competitionId}/reveal")
async def reveal_results(competitionId: str, _user: dict = Depends(require_admin)):
    """Publica el resultado definitivo de una competencia con el ranking congelado."""
    competition = await db["competition"].find_one({"id": competitionId}, {"_id": 0})
    if not competition:
        raise HTTPException(status_code=404, detail="Competición no encontrada")
    competition = await sync_competition_status(competition)
    if competition["status"] != "completed":
        raise HTTPException(status_code=400, detail="La competencia aún no termina")
    if competition["resultsPending"]:
        raise HTTPException(status_code=409, detail="Aún se evalúan los últimos envíos. Inténtalo en un minuto.")
    await db["competition"].update_one({"id": competitionId}, {"$set": {"resultsRevealed": True}})
    await manager.broadcast(competitionId, {"event": "results_revealed", "data": {}})
    return {"message": "Resultado revelado"}


class TestCaseUpsert(BaseModel):
    cases: list[TestCase]


async def _require_problem(competition_id: str, problem_id: str) -> None:
    if not await db["competition"].find_one({"id": competition_id, "problems.id": problem_id}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Ese problema no pertenece a la competencia")


@router.put("/{competitionId}/problems/{problemId}/testcases")
async def upsert_testcases(
    competitionId: str, problemId: str, body: TestCaseUpsert, _user: dict = Depends(require_admin),
):
    """Casos de prueba de un problema en esta competencia; no toca los del banco."""
    await _require_problem(competitionId, problemId)
    if not body.cases:
        raise HTTPException(status_code=400, detail="Se necesita al menos un caso de prueba")
    await save_competition_cases(competitionId, problemId, [c.model_dump() for c in body.cases])
    return {"message": f"{len(body.cases)} casos de prueba guardados", "problemId": problemId}


@router.get("/{competitionId}/problems/{problemId}/testcases")
async def get_testcases(competitionId: str, problemId: str, _user: dict = Depends(require_admin)):
    await _require_problem(competitionId, problemId)
    return {"problemId": problemId, "cases": await competition_cases(competitionId, problemId)}


def _without_none(policy: dict | None) -> dict:
    return {k: v for k, v in (policy or {}).items() if v is not None}


@router.patch("/{competitionId}")
async def update_competition(
    competitionId: str,
    update: CompetitionUpdate,
    _user: dict = Depends(require_admin),
):
    """Admin endpoint to partially update a competition."""
    existing = await db["competition"].find_one({"id": competitionId})
    if not existing:
        raise HTTPException(status_code=404, detail="Competición no encontrada")

    # Build update dict — only include fields that were explicitly set
    update_data = update.model_dump(mode="json", exclude_none=True)

    if not update_data:
        raise HTTPException(status_code=400, detail="No se proporcionaron campos para actualizar")

    # Handle problems update: strip testCases, upsert them separately, and resolve
    # any bank-referenced problem_ids alongside inline problems.
    if "problems" in update_data or "problem_ids" in update_data:
        given: dict[str, list] = {}
        inline = update_data.pop("problems", [])
        for p in inline:
            p["id"] = p.get("id") or str(uuid.uuid4())
            given[p["id"]] = p.pop("testCases", [])

        bank_problems = await _resolve_bank_problems(update_data.pop("problem_ids", []) or [])
        update_data["problems"] = bank_problems + inline
        cases = await _require_cases(competitionId, update_data["problems"], given)
    else:
        cases = {}

    # Recompute status from the resulting dates instead of trusting whatever
    # `status` the client sent — the admin dashboard always includes the value
    # that was current when the edit dialog opened, which goes stale the
    # moment start/end time change (e.g. editing an "upcoming" competition to
    # start now doesn't flip its dropdown to "active"). compute_effective_status
    # still honors an explicit "completed"/"inactive" in the payload, so
    # intentional terminal states are preserved.
    merged = {**existing, **update_data}
    _check_freeze(merged)

    if "scoringPolicy" in update_data and _without_none(update_data["scoringPolicy"]) != _without_none(existing.get("scoringPolicy")):
        if await db["participations"].find_one({"competitionId": competitionId, "submissions.0": {"$exists": True}}):
            raise HTTPException(
                status_code=400, detail="Ya hay problemas resueltos: no se puede cambiar la forma de puntuar"
            )

    now = datetime.now(timezone.utc)
    old_end, new_end = end_of(existing), end_of(merged)
    in_future = bool(new_end and new_end > now)
    # El panel reenvía la hora sin segundos: menos de un minuto no es un cambio.
    extended = in_future and bool(old_end) and abs(new_end - old_end) >= timedelta(minutes=1)
    requested = update_data.get("status")
    close_now = requested == "completed" and existing.get("status") != "completed"

    if existing.get("status") == "completed" and in_future and (
        extended or requested in ("active", "upcoming")
    ):
        update_data.update(reopened_fields(existing))
        merged = {**merged, **update_data, "status": "active"}
    elif close_now:
        merged["status"] = existing.get("status")  # lo cierra finalize_competition
    effective = compute_effective_status(merged)
    # Vencida pero sin cerrar: se deja abierta para que el cierre asigne el podio.
    expired = effective == "completed" and existing.get("status") != "completed"
    update_data["status"] = "active" if expired or (close_now and effective == "inactive") else effective

    for prob_id, problem_cases in cases.items():
        await save_competition_cases(competitionId, prob_id, problem_cases)

    try:
        await db["competition"].update_one(
            {"id": competitionId},
            {"$set": update_data},
        )
    except Exception:
        logger.exception("Error al actualizar la competición")
        raise HTTPException(status_code=500, detail="Error interno del servidor")

    fresh = await db["competition"].find_one({"id": competitionId}, {"_id": 0})
    if fresh:
        await finalize_competition(fresh, force=close_now)

    return {"message": "Competición actualizada", "id": competitionId}


@router.delete("/{competitionId}")
async def delete_competition(competitionId: str, _user: dict = Depends(require_admin)):
    """Admin endpoint to permanently delete a competition and its maze data."""
    result = await db["competition"].delete_one({"id": competitionId})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Competición no encontrada")

    await db["maze_configs"].delete_one({"competitionId": competitionId})
    await db["maze_progress"].delete_many({"competitionId": competitionId})
    for name in ("participations", "competition_testcases", "solve_order", "attempts", "problem_opens",
                 "reference_solutions"):
        await db[name].delete_many({"competitionId": competitionId})

    return {"message": "Competición eliminada", "id": competitionId}

