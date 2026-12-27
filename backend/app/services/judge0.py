import asyncio
import base64
import os
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import List, Literal

import httpx
from urllib.parse import urlparse

JUDGE0_API_URL = os.getenv("JUDGE0_API_URL", "https://judge0.maosuarez.com")
JUDGE0_API_KEY = os.getenv("JUDGE0_API_KEY", "")

# Validate JUDGE0_API_URL at module load time to catch misconfigurations early.
_DEFAULT_ALLOWED_HOSTS = {"judge0.maosuarez.com"}
_allowed_hosts_env = os.getenv("JUDGE0_ALLOWED_HOSTS", "")
_ALLOWED_HOSTS = (
    {h.strip() for h in _allowed_hosts_env.split(",") if h.strip()}
    if _allowed_hosts_env
    else _DEFAULT_ALLOWED_HOSTS
)

def _validate_judge0_url(url: str) -> None:
    if not url.startswith("https://"):
        raise RuntimeError(
            f"JUDGE0_API_URL must start with 'https://'. Got: {url!r}"
        )
    parsed = urlparse(url)
    if parsed.hostname not in _ALLOWED_HOSTS:
        raise RuntimeError(
            f"JUDGE0_API_URL host '{parsed.hostname}' is not in the allowlist {_ALLOWED_HOSTS}. "
            "Add it via the JUDGE0_ALLOWED_HOSTS env var (comma-separated)."
        )

_validate_judge0_url(JUDGE0_API_URL)

LANGUAGE_NAMES = {
    71: "Python 3",
    62: "Java",
    54: "C++",
    63: "JavaScript",
}

# Cuántos casos de un mismo envío se evalúan a la vez, y cuánto puede tardar el
# conjunto. El presupuesto queda por debajo del maxDuration de la función (60 s).
JUDGE0_CONCURRENCY = int(os.getenv("JUDGE0_CONCURRENCY", "4"))
JUDGE_BUDGET_SECONDS = float(os.getenv("JUDGE_BUDGET_SECONDS", "45"))

# Salida del participante que se le devuelve al probar.
MAX_OUTPUT_CHARS = 2000


class JudgeUnavailable(Exception):
    """El juez no pudo dar un veredicto: no dice nada sobre la solución."""


@dataclass(frozen=True)
class Verdict:
    kind: Literal["accepted", "wrong", "time_limit", "runtime", "compile"]
    message: str = ""
    case: int = 0  # primer caso fallido, desde 1

    @property
    def passed(self) -> bool:
        return self.kind == "accepted"

    def penalized(self, samples: int = 1) -> bool:
        """No penalizan compilar mal ni fallar un caso visible (los primeros
        `samples`): suelen delatar un error de formato, no de lógica."""
        return self.kind in ("wrong", "time_limit", "runtime") and self.case > samples


def _b64(text: str) -> str:
    return base64.b64encode(text.encode("utf-8")).decode("ascii")


def _unb64(text: str | None) -> str:
    return base64.b64decode(text).decode("utf-8", errors="replace") if text else ""


def _read_result(result: dict, case: int, time_limit: float) -> Verdict:
    status = result.get("status") or {}
    status_id = status.get("id")
    if status_id == 3:
        return Verdict("accepted")
    # Un fallo de compilación es de todo el envío, no de un caso concreto.
    if status_id == 6:
        return Verdict("compile", f"Error de compilación:\n{_unb64(result.get('compile_output'))[:2000]}", case)
    # El código corre y va bien, solo es lento: se explica para que no se
    # confunda con un caso fallido ni con un problema del juez.
    if status_id == 5:
        return Verdict("time_limit", (
            f"Caso {case}: límite de tiempo excedido ({time_limit:g} s). No es un fallo del juez: "
            "tu solución es demasiado lenta y necesita un algoritmo más eficiente."
        ), case)
    if status_id == 4:
        return Verdict("wrong", f"Caso {case}: respuesta incorrecta.", case)
    if status_id in range(7, 13):
        stderr = _unb64(result.get("stderr")) or _unb64(result.get("compile_output"))
        return Verdict("runtime", f"Caso {case}: error de ejecución. {stderr[:300]}".strip(), case)
    # 1/2 = sin terminar, 13 = error interno del juez, 14 = ejecutable inválido.
    raise JudgeUnavailable(f"estado {status_id}: {status.get('description')}")


@asynccontextmanager
async def _judge(source_code: str, language_id: int, time_limit: float, memory_limit: int, concurrency: int = JUDGE0_CONCURRENCY):
    """Entrega `run(case)`, que ejecuta un caso y devuelve la respuesta de Judge0.
    Limita la concurrencia y el tiempo del conjunto; sus fallos son JudgeUnavailable."""
    if not JUDGE0_API_KEY:
        raise JudgeUnavailable("JUDGE0_API_KEY no configurado")

    slots = asyncio.Semaphore(concurrency)
    source_b64 = _b64(source_code)

    try:
        async with asyncio.timeout(JUDGE_BUDGET_SECONDS):
            async with httpx.AsyncClient(timeout=JUDGE_BUDGET_SECONDS) as client:
                async def run(case: dict) -> dict:
                    async with slots:
                        # base64_encoded=true: compiler diagnostics (e.g. GCC's Unicode
                        # smart quotes around identifiers) break Judge0's plain-text mode,
                        # which silently drops the real error and returns an opaque
                        # "cannot be converted to UTF-8" response instead.
                        resp = await client.post(
                            f"{JUDGE0_API_URL}/submissions",
                            params={"base64_encoded": "true", "wait": "true"},
                            json={
                                "source_code": source_b64,
                                "language_id": language_id,
                                "stdin": _b64(case.get("input", "")),
                                "expected_output": _b64(case.get("expected", "")),
                                "cpu_time_limit": time_limit,
                                "memory_limit": memory_limit * 1024,  # Judge0 expects KB
                            },
                            headers={"Content-Type": "application/json", "X-Auth-Token": JUDGE0_API_KEY},
                        )
                    resp.raise_for_status()
                    return resp.json()

                yield run
    except (httpx.HTTPError, TimeoutError, ValueError) as exc:
        raise JudgeUnavailable(f"{type(exc).__name__}: {exc}") from exc


async def judge_submission(
    source_code: str,
    language_id: int,
    test_cases: List[dict],
    time_limit: float = 2.0,
    memory_limit: int = 256,
) -> Verdict:
    """Evalúa el código contra todos los casos e informa del primer fallo por
    orden. Lanza JudgeUnavailable si el juez falla o no termina a tiempo."""
    if not test_cases:
        raise JudgeUnavailable("el problema no tiene casos de prueba")

    async with _judge(source_code, language_id, time_limit, memory_limit) as run:
        tasks = [asyncio.create_task(run(c)) for c in test_cases]
        try:
            # En orden: el veredicto no depende de qué caso termine antes.
            for number, task in enumerate(tasks, 1):
                verdict = _read_result(await task, number, time_limit)
                if not verdict.passed:
                    return verdict
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
    return Verdict("accepted")


async def run_samples(
    source_code: str, language_id: int, samples: List[dict], time_limit: float = 2.0, memory_limit: int = 256,
    concurrency: int = JUDGE0_CONCURRENCY,
) -> list[tuple[Verdict, str]]:
    """Ejecuta los casos dados y devuelve el veredicto y la salida de cada uno."""
    async with _judge(source_code, language_id, time_limit, memory_limit, concurrency) as run:
        results = await asyncio.gather(*(run(c) for c in samples))
        return [
            (_read_result(r, number, time_limit), _unb64(r.get("stdout"))[:MAX_OUTPUT_CHARS])
            for number, r in enumerate(results, 1)
        ]
