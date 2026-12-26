"""Cuánto vale un problema según quién lo resolvió antes y los fallos previos.

    puntos = máx(mínimo · base, base · máx(piso, 1 − paso · k) − descuento · f)

k = equipos que lo resolvieron antes; f = fallos propios que penalizan. Una
competencia sin `scoringPolicy` conserva el puntaje fijo por dificultad.
Se calcula en centésimas enteras para que el redondeo no dependa de floats."""


def _penalty_hundredths(scoring: dict, policy: dict) -> int:
    fixed = policy.get("failPenalty")
    # Por defecto, el 10 % de lo que vale un problema fácil.
    return fixed * 100 if fixed is not None else scoring.get("easy", 0) * 10


def fail_penalty(competition: dict) -> float:
    """Puntos que cuesta cada fallo (0 si la competencia usa puntaje fijo)."""
    policy = competition.get("scoringPolicy")
    return _penalty_hundredths(competition.get("scoring", {}), policy) / 100 if policy else 0


def base_points(competition: dict, difficulty: str) -> int:
    return competition.get("scoring", {}).get(difficulty, 0)


def problem_points(competition: dict, difficulty: str, solved_before: int, failures: int) -> int:
    base = base_points(competition, difficulty)
    policy = competition.get("scoringPolicy")
    if not policy:
        return base
    share = max(policy["orderFloor"], 100 - policy["orderStep"] * solved_before)
    value = base * share - _penalty_hundredths(competition.get("scoring", {}), policy) * failures
    return (max(base * policy["minShare"], value) + 50) // 100


def minimum_total(competition: dict) -> int:
    """Puntos garantizados a quien resuelva todo, por tarde y mal que vaya."""
    share = (competition.get("scoringPolicy") or {}).get("minShare", 100)
    return sum(
        (base_points(competition, p.get("difficulty")) * share + 50) // 100
        for p in competition.get("problems") or []
    )
