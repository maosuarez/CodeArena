"""Simulación de un evento completo contra el stack de QA:
1. 20 equipos resuelven 5 problemas a la vez, con fallos; el marcador debe coincidir
   con el cálculo hecho aquí, sin usar el código del backend.
2. El podio del laberinto se completa con el ranking congelado: ninguna respuesta
   pública cambia hasta que se revela el resultado."""
import asyncio, random, sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import httpx
import probe
from probe import API, SOL, check, db, prob, uid, user

SCORING = {"easy": 100, "medium": 200, "hard": 300}
CASES = [{"input": "1 2", "expected": "3"}, {"input": "5 5", "expected": "10"}]
MAZE = {"nodes": [{"id": n, "label": n, "x": 0, "y": 0} for n in "AB"], "startNodeId": "A", "goalNodeId": "B",
        "doors": [{"id": "d", "from_node": "A", "to_node": "B", "cost": 100}]}

def expected(base, order, failures):
    """5 % menos por equipo previo hasta 50 %; 10 puntos por fallo; mínimo 30 %."""
    return max(round(base * .3), round(base * max(.5, 1 - .05 * (order - 1))) - 10 * failures)

async def main():
    rnd = random.Random(7)
    c = httpx.AsyncClient(base_url=API, timeout=90); admin = user(admin=True)

    async def comp(problems, start, **k):
        r = await c.post("/competition/create", headers=admin, json={"title": "E" + uid(), "description": "", "maxTeamSize": 3,
            "date": (datetime.now(timezone.utc) + timedelta(minutes=start)).isoformat(), "status": "active", "duration": 60,
            "rules": [], "scoring": SCORING, "problems": problems, **k})
        r.raise_for_status(); return r.json()["id"]
    async def team(cid):
        h = user(); r = await c.post("/teams/create", headers=h, json={"teamName": "T" + uid(), "maxMembers": 3, "avatar": "", "color": "blue"})
        code = r.json()["team"]["code"]
        (await c.post("/competition/join", headers=h, json={"teamCode": code, "competitionId": cid})).raise_for_status()
        return h, r.json()["team"]["teamName"]
    submit = lambda h, cid, pid, src=SOL: c.post(f"/competition/submission/{cid}/{pid}", headers=h, json={"source_code": src, "language_id": 71})

    # 1. Veinte equipos a la vez
    problems = [prob(difficulty=d, testCases=CASES) for d in ("easy", "easy", "medium", "medium", "hard")]
    level = {p["id"]: p["difficulty"] for p in problems}
    cid = await comp(problems, -5, freezeMinutes=0, scoringPolicy={"orderStep": 5, "orderFloor": 50, "minShare": 30})
    teams = [await team(cid) for _ in range(20)]
    plans = [{pid: (rnd.randint(0, 4), rnd.randint(0, 1)) for pid in rnd.sample(list(level), rnd.randint(1, 5))} for _ in teams]
    async def play(h, plan):
        won = {}
        for pid, (penalized, sample) in plan.items():
            codes = [(await submit(h, cid, pid, "print(3)")).status_code for _ in range(penalized)]      # falla el caso 2
            codes += [(await submit(h, cid, pid, "print(0)")).status_code for _ in range(sample)]         # falla el ejemplo
            assert set(codes) <= {400}, codes
            r = await submit(h, cid, pid); assert r.status_code == 200, r.text
            won[pid] = r.json()["submission"]
        return won
    results = await asyncio.gather(*[play(h, plan) for (h, _), plan in zip(teams, plans)])
    orders, wrong, totals = defaultdict(list), [], {}
    for (_, name), plan, won in zip(teams, plans, results):
        totals[name] = 0
        for pid, s in won.items():
            want = expected(SCORING[level[pid]], s["order"], plan[pid][0])
            orders[pid].append(s["order"]); totals[name] += want
            if (s["points"], s["failures"]) != (want, plan[pid][0]): wrong.append((s, want, plan[pid]))
    check("20 equipos: puntos y fallos de cada envío coinciden con el cálculo", not wrong, wrong[:2] or f"{sum(map(len, results))} aceptados")
    check("20 equipos: las posiciones por problema no se repiten ni saltan", all(sorted(o) == list(range(1, len(o) + 1)) for o in orders.values()), dict(Counter(map(len, orders.values()))))
    ranking = (await c.get(f"/ranking/{cid}")).json()["ranking"]
    check("20 equipos: el ranking coincide con el cálculo", {t["name"]: t["points"] for t in ranking} == totals
          and [t["points"] for t in ranking] == sorted(totals.values(), reverse=True), [t["points"] for t in ranking][:6])

    # 2. Podio completado durante el congelamiento
    p, extra = prob(testCases=CASES), prob(testCases=CASES)
    cid = await comp([p, extra], -45, freezeMinutes=30)
    (await c.post(f"/maze/{cid}", headers=admin, json=MAZE)).raise_for_status()
    (rival, _), *runners = [await team(cid) for _ in range(4)]
    async def public():
        out = {"ranking": (await c.get(f"/ranking/{cid}")).json(), "detalle": (await c.get(f"/competition/{cid}")).json(),
               "lista": next(x for x in (await c.get("/competition/all")).json()["list"] if x["id"] == cid),
               "rival": (await c.get(f"/competition/private/{cid}", headers=rival)).json(), "laberinto": (await c.get(f"/maze/{cid}/state", headers=rival)).json()}
        out["ranking"]["competition"].pop("resTime"); return out
    before = await public()
    hidden = []
    for h, _ in runners:
        (await submit(h, cid, p["id"])).raise_for_status()
        r = await c.post(f"/maze/{cid}/unlock", headers=h, json={"door_id": "d"}); r.raise_for_status(); hidden.append(r.json().get("positionHidden"))
    after = await public()
    check("podio congelado: ninguna respuesta pública cambia", before == after, [k for k in before if before[k] != after[k]])
    check("podio congelado: a quien llega se le oculta el puesto", hidden == [True] * 3, hidden)
    r = await submit(rival, cid, p["id"])
    check("podio congelado: el resto puede seguir jugando", r.status_code == 200, r.status_code)
    before = await public()
    (await c.patch(f"/competition/{cid}", headers=admin, json={"status": "completed"})).raise_for_status()
    after = await public(); info = after["ranking"]["competition"]
    check("podio congelado: al terminar sigue oculto", info["status"] == "completed" and not info["podium"] and not info["winner"]
          and after["ranking"]["ranking"] == before["ranking"]["ranking"], info["status"])
    (await c.post(f"/competition/{cid}/reveal", headers=admin)).raise_for_status()
    info = (await public())["ranking"]["competition"]
    check("podio congelado: al revelar aparece en orden de llegada", [x["teamName"] for x in info["podium"]] == [n for _, n in runners], len(info["podium"]))
    await c.aclose()

if __name__ == "__main__":
    asyncio.run(main()); sys.exit(bool(probe.bad))
