"""El cliente de Judge0: orden de los casos, paralelismo y presupuesto."""
import asyncio
import time

import httpx
import pytest

from app.services import judge0
from app.services.judge0 import JudgeUnavailable, _unb64, judge_submission


@pytest.fixture
def judge0_api(monkeypatch):
    """Sustituye a Judge0: `handler(n)` recibe el número escrito en stdin."""
    real_client = httpx.AsyncClient

    def install(handler):
        async def respond(request: httpx.Request) -> httpx.Response:
            import json
            result = await handler(int(_unb64(json.loads(request.content)["stdin"])))
            return result if isinstance(result, httpx.Response) else httpx.Response(200, json={"status": {"id": result}})
        monkeypatch.setattr(judge0, "JUDGE0_API_KEY", "x")
        monkeypatch.setattr(
            judge0.httpx, "AsyncClient",
            lambda **kw: real_client(transport=httpx.MockTransport(respond), **kw),
        )
    return install


def cases(n: int) -> list[dict]:
    return [{"input": str(i), "expected": ""} for i in range(1, n + 1)]


async def test_reports_first_failure_by_order(judge0_api):
    async def handler(n):
        await asyncio.sleep(0.2 if n == 2 else 0)
        return {2: 4, 3: 5}.get(n, 3)
    judge0_api(handler)
    verdict = await judge_submission("x", 71, cases(5))
    assert (verdict.kind, verdict.case) == ("wrong", 2)


async def test_many_cases_run_in_parallel(judge0_api):
    async def handler(_):
        await asyncio.sleep(0.05)
        return 3
    judge0_api(handler)
    start = time.monotonic()
    assert (await judge_submission("x", 71, cases(30))).passed
    assert time.monotonic() - start < 1.0  # en serie serían 1,5 s


async def test_budget_bounds_a_slow_judge(judge0_api, monkeypatch):
    async def handler(_):
        await asyncio.sleep(10)
        return 3
    judge0_api(handler)
    monkeypatch.setattr(judge0, "JUDGE_BUDGET_SECONDS", 0.2)
    start = time.monotonic()
    with pytest.raises(JudgeUnavailable):
        await judge_submission("x", 71, cases(30))
    assert time.monotonic() - start < 1


@pytest.mark.parametrize("result", [13, 1, httpx.Response(500)])
async def test_judge_problems_are_not_verdicts(judge0_api, result):
    async def handler(_):
        return result
    judge0_api(handler)
    with pytest.raises(JudgeUnavailable):
        await judge_submission("x", 71, cases(1))


async def test_samples_return_the_program_output(judge0_api):
    async def handler(n):
        return httpx.Response(200, json={"status": {"id": 3 if n == 1 else 4}, "stdout": judge0._b64(f"salida {n}")})
    judge0_api(handler)
    results = await judge0.run_samples("x", 71, cases(2))
    assert [(v.passed, out) for v, out in results] == [(True, "salida 1"), (False, "salida 2")]
