"""Sondas de auditoría contra el stack de QA. Cada sonda describe el comportamiento
ESPERADO; "FALLA" = el defecto se reproduce. Los usuarios se insertan directo en
Mongo para no depender del límite de registro."""
import asyncio, os, statistics, sys, time, uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
import httpx, pymongo
from jose import jwt
from passlib.hash import bcrypt

API = "http://127.0.0.1:8000"; WEB = "http://127.0.0.1:3000/backend"
DELAY = Path(__file__).parent.parent / "sim" / "judge_delay"
db = pymongo.MongoClient("mongodb://127.0.0.1:27018")["codearena_audit"]
PW = bcrypt.using(rounds=12).hash("clave1234")
bad = 0
def check(name, ok, detail=""):
    global bad; bad += not ok
    print(f"{'ok   ' if ok else 'FALLA'} {name}  [{detail}]")
uid = lambda: uuid.uuid4().hex[:6]
def user(team="", admin=False, name=None):
    name = name or "u" + uid()
    r = db.users.insert_one({"username": name, "email": f"{name}@x.co", "password": PW, "teamCode": team, "is_admin": admin})
    t = jwt.encode({"id": str(r.inserted_id), "exp": int(time.time()) + 7200}, "audit", algorithm="HS256")
    return {"Authorization": f"Bearer {t}"}
SOL = "a,b=map(int,input().split());print(a+b)"
def prob(**k): return {"id": "p" + uid(), "title": "Suma", "difficulty": "easy", "statement": "SECRETO", "testCases": [{"input": "1 2", "expected": "3"}], **k}

MAZE = {"nodes": [{"id": n, "label": n, "x": 0, "y": 0} for n in "AB"], "doors": [{"id": "d", "from_node": "A", "to_node": "B", "cost": 100}], "startNodeId": "A", "goalNodeId": "B"}

async def load(c, admin, comp, prob):
    # 10. Carga: 60 equipos leyendo a la vez; login en paralelo bloquea el event loop
    L = await comp([prob() for _ in range(8)]); hs = []
    for _ in range(60):
        k = uid().upper(); db.teams.insert_one({"code": k, "teamName": k, "avatar": "", "color": "", "maxMembers": 3, "currentMembers": 1, "points": 0, "submissions": []}); hs.append(user(k)); db.competition.update_one({"id": L}, {"$push": {"teams": k}})
    await c.post(f"/maze/{L}", headers=admin, json=MAZE)
    async def timed(co): t0 = time.time(); r = await co; return time.time() - t0, r.status_code
    c2 = httpx.AsyncClient(base_url=API, timeout=60, limits=httpx.Limits(max_connections=400))
    for name, path in [("private", f"/competition/private/{L}"), ("maze/state", f"/maze/{L}/state"), ("ranking", f"/ranking/{L}")]:
        await c2.aclose(); c2 = httpx.AsyncClient(base_url=API, timeout=60, limits=httpx.Limits(max_connections=400))  # sin conexiones ociosas
        one = (await timed(c2.get(path, headers=hs[0])))[0]
        rs = await asyncio.gather(*[timed(c2.get(path, headers=x)) for x in hs * 3]); ts = sorted(x[0] for x in rs)
        print(f"info  carga {name}: 1 petición={one*1000:.0f}ms; 180 concurrentes p50={ts[90]*1000:.0f}ms p95={ts[171]*1000:.0f}ms errores={sum(x[1]!=200 for x in rs)}")
    await c2.aclose(); c2 = httpx.AsyncClient(base_url=API, timeout=60)
    lg = [c2.post("/auth/login", data={"username": "nadie" , "password": "x"}) for _ in range(1)]
    await asyncio.gather(*lg); u = db.users.find_one({"password": PW})["username"]
    tasks = [asyncio.create_task(timed(c2.post("/auth/login", data={"username": u, "password": "clave1234"}))) for _ in range(8)]
    await asyncio.sleep(0.05); dt, _ = await timed(c2.get("/health")); res = await asyncio.gather(*tasks)
    print(f"info  /health durante 8 logins simultáneos: {dt*1000:.0f}ms; códigos {[x[1] for x in res]}")

async def main():
    c = httpx.AsyncClient(base_url=API, timeout=60); admin = user(admin=True)
    async def comp(problems=(), start=-10, dur=60, **k):
        r = await c.post("/competition/create", headers=admin, json={"title": "C" + uid(), "description": "", "maxTeamSize": 3,
            "date": (datetime.now(timezone.utc) + timedelta(minutes=start)).isoformat(), "status": "active", "duration": dur,
            "rules": [], "scoring": {"easy": 100, "medium": 200, "hard": 300}, "problems": list(problems), "freezeMinutes": 0, **k})
        r.raise_for_status(); return r.json()["id"]
    async def team(size=3):
        h = user(); r = await c.post("/teams/create", headers=h, json={"teamName": "T" + uid(), "maxMembers": size, "avatar": "", "color": "blue"})
        return h, r.json().get("team", {}).get("code"), r
    join = lambda h, code, cid: c.post("/competition/join", headers=h, json={"teamCode": code, "competitionId": cid})
    submit = lambda h, cid, pid, src=SOL: c.post(f"/competition/submission/{cid}/{pid}", headers=h, json={"source_code": src, "language_id": 71})

    if "--carga" in sys.argv: return await load(c, admin, comp, prob)
    # 1. Aislamiento entre competencias
    p = prob(); await c.post("/problems/create", headers=admin, json=p)
    a, b = await comp(problem_ids=[p["id"]]), await comp(problem_ids=[p["id"]])
    h, code, _ = await team(); await join(h, code, a); await join(h, code, b)
    r = await submit(h, a, p["id"]); assert r.status_code == 200, r.text
    rk = (await c.get(f"/ranking/{b}")).json()["ranking"][0]
    check("puntos de la competencia A no aparecen en B", rk["points"] == 0, f"B muestra {rk['points']} pts, {rk['solves']} resueltos")
    maze = {"nodes": [{"id": n, "label": n, "x": 0, "y": 0} for n in "AB"], "doors": [{"id": "d", "from_node": "A", "to_node": "B", "cost": 100}], "startNodeId": "A", "goalNodeId": "B"}
    await c.post(f"/maze/{b}", headers=admin, json=maze)
    r = await c.post(f"/maze/{b}/unlock", headers=h, json={"door_id": "d"})
    check("puntos de A no compran puertas en el laberinto de B", r.status_code != 200, f"{r.status_code} reachedGoal={r.json().get('reachedGoal')}")
    r = await submit(h, b, p["id"]); check("un problema del banco se puede resolver en B tras resolverlo en A", r.status_code == 200, r.text[:90])

    # 2. Borrar un problema del banco usado por una competencia viva
    p2 = prob(); await c.post("/problems/create", headers=admin, json=p2); d = await comp(problem_ids=[p2["id"]])
    h2, code2, _ = await team(); await join(h2, code2, d); await c.delete(f"/problems/{p2['id']}", headers=admin)
    r = await submit(h2, d, p2["id"]); check("borrar del banco no rompe competencias en curso", r.status_code == 200, r.text[:90])

    # 3. Cierre durante la evaluación
    p3 = prob(); e = await comp([p3], start=-60, dur=60, end_time=(datetime.now(timezone.utc) + timedelta(seconds=2)).isoformat())
    h3, code3, _ = await team(); await join(h3, code3, e); DELAY.write_text("4")
    t = asyncio.create_task(submit(h3, e, p3["id"])); await asyncio.sleep(2.7)
    r0 = (await c.get(f"/ranking/{e}")).json(); r = await t; DELAY.unlink()
    r1 = (await c.get(f"/ranking/{e}")).json()
    print(f"info  envío en vuelo al cierre (el podio debe esperar): respuesta {r.status_code}; ranking pts antes={r0['ranking'][0]['points']} después={r1['ranking'][0]['points']}, estado={r0['competition']['status']}")
    check("el marcador no cambia después de coronar al ganador", not r0["competition"]["podium"] and r1["competition"]["winnerName"], r1["competition"]["podium"])

    # 4. Podio sin puntos
    z = await comp([prob()], start=-60, dur=1); hz, cz, _ = await team()
    r = await join(hz, cz, z); check("no se puede inscribir en una competencia terminada", r.status_code != 200, r.status_code)
    w = (await c.get(f"/ranking/{z}")).json()["competition"]; check("un equipo con 0 puntos no es coronado ganador", not w["winnerName"], w["winnerName"])

    # 5. Reabrir extendiendo la hora de fin
    r = await c.patch(f"/competition/{z}", headers=admin, json={"status": "active", "end_time": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()})
    s = (await c.get(f"/competition/{z}")).json()["competition"]; check("al extender una competencia ya cerrada se limpia el podio", not s.get("podium"), f"status={s['status']} podium={len(s.get('podium') or [])}")

    # 6. Validaciones
    _, _, r = await team(50); check("maxMembers=50 se rechaza", r.status_code >= 400, r.status_code)
    hb, cb, _ = await team(10); f = await comp([prob()], maxTeamSize=1)
    for _ in range(2): await c.post("/teams/join", headers=user(), json={"teamCode": cb})
    r = await join(hb, cb, f); check("equipo de 3 no entra a competencia con maxTeamSize=1", r.status_code >= 400, r.status_code)
    r = await c.put("/users/change-password", headers=user(), json={"current_password": "clave1234", "new_password": "1"})
    check("cambiar contraseña a '1' se rechaza", r.status_code >= 400, r.status_code)
    try: await comp([prob(testCases=[])]); accepted = True
    except httpx.HTTPStatusError: accepted = False
    check("no se puede publicar un problema sin casos de prueba", not accepted)
    out = user(); r = await c.get(f"/competition/private/{f}", headers=out)
    check("quien no está inscrito no ve enunciados", "SECRETO" not in r.text, r.status_code)
    r = await c.post(f"/competition/{f}/cheer", headers=h, json={"message": "hola"})
    check("no se puede animar en una competencia ajena", r.status_code >= 400, r.status_code)
    r = await c.post(f"/maze/{f}", headers=admin, json={**maze, "doors": [{**maze["doors"][0], "cost": -500}]})
    check("puerta con costo negativo se rechaza", r.status_code >= 400, r.status_code)

    # 7. Cambio de equipo en plena competencia (llevar soluciones a otro equipo)
    j = await comp([prob()]); hj, cj, _ = await team(); _, ck, _ = await team(); await join(hj, cj, j)
    r = await c.post("/teams/join", headers=hj, json={"teamCode": ck}); check("no se cambia de equipo con la competencia activa", r.status_code >= 400, r.status_code)

    # 8. Juez caído: ¿se distingue de respuesta incorrecta?
    DELAY.write_text("50"); ph = prob(); q = await comp([ph]); hq, cq, _ = await team(); await join(hq, cq, q)
    t0 = time.time(); r = await submit(hq, q, ph["id"]); DELAY.unlink()
    check("fallo del juez devuelve 5xx, no 400 de solución", r.status_code >= 500, f"{r.status_code} en {time.time()-t0:.0f}s {r.text[:80]}")

    # 9. Límite por IP a través del proxy
    db.users.delete_many({"username": {"$regex": "^rl"}}); codes = []
    async with httpx.AsyncClient(timeout=30) as w:
        for i in range(12):
            n = "rl" + uid(); r = await w.post(WEB + "/users/register", headers={"X-Forwarded-For": f"10.0.0.{i}"}, json={"username": n, "email": f"{n}@x.co", "password": "clave1234"}); codes.append(r.status_code)
    check("12 alumnos de IPs distintas pueden registrarse", 429 not in codes, codes)

    await load(c, admin, comp, prob)
    print(f"\n{bad} comportamientos esperados NO se cumplen")
if __name__ == "__main__": asyncio.run(main())
