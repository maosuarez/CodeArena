"""Siembra datos verosímiles para revisar el diseño (nombres largos, puntajes variados)
e imprime JSON: tres competencias (en vivo, próxima, finalizada) y ocho equipos.

Uso: gallery_seed.py [etiqueta]. Solo reemplaza la siembra anterior con la misma
etiqueta: las pruebas usan la suya y no borran la partida de quien revisa a mano."""
import json, sys, uuid
from datetime import datetime, timedelta, timezone
import pymongo
from passlib.hash import bcrypt
db = pymongo.MongoClient("mongodb://127.0.0.1:27018")["codearena_audit"]
TAG = sys.argv[1] if len(sys.argv) > 1 else "manual"
x = f"{TAG}{uuid.uuid4().hex[:5]}"; now = datetime.now(timezone.utc); PW = "clave1234"; hp = bcrypt.using(rounds=10).hash(PW)
TEAMS = [("Quetzales", "🚀", "blue"), ("Los Recursivos Anónimos", "🔥", "red"), ("Jaguares", "⚡", "green"), ("Null Pointers", "💎", "purple"),
         ("Big O No", "🎯", "orange"), ("Segmentation Fault del Caribe", "🌟", "pink"), ("Byte Me", "🏆", "blue"), ("Los Nuevos", "🎮", "green")]
PROBLEMS = [("Suma de dos números", "easy"), ("Palíndromos", "easy"), ("Paréntesis balanceados", "medium"), ("Ruta más corta en la grilla", "medium"), ("Subsecuencia creciente máxima", "hard")]
# Todos los problemas aceptan la suma de dos enteros; los dos primeros casos son visibles.
CASES = [{"input": f"{a} {b}", "expected": str(a + b), "sample": i < 2} for i, (a, b) in enumerate([(1, 2), (10, -4), (0, 0), (99999, 1)])]
POINTS = {"easy": 100, "medium": 200, "hard": 300}
SOLVED = [[0, 1, 2], [0, 1, 2, 3], [0, 2, 4], [0, 1, 3], [0, 1], [0, 2], [0], []]
STATEMENT = "Dada una secuencia de enteros, calcula el resultado pedido.\n\nEntrada\nLa primera línea contiene n (1 ≤ n ≤ 10^5). La segunda, n enteros.\n\nSalida\nUn único entero con la respuesta."
db.competition.delete_many({"id": {"$regex": f"^(vivo|prox|fin)-{TAG}"}})  # las de una siembra anterior
codes = ["".join(chr(65 + b % 26) for b in uuid.uuid4().bytes[:6]) for _ in TEAMS]
users = [("ana", codes[0], 0), ("luis", codes[0], 0), ("solo", "", 0), ("adm", "", 1)] + [(f"cap{i}", c, 0) for i, c in enumerate(codes) if i]
db.users.insert_many([{"username": f"{n}_{x}", "email": f"{n}_{x}@x.co", "password": hp, "teamCode": t, "is_admin": bool(a)} for n, t, a in users])
db.teams.insert_many([{"code": c, "teamName": n, "avatar": a, "color": k, "maxMembers": 3, "currentMembers": 1 + (i == 0), "points": 0, "submissions": [],
                       "creatorUsername": f"ana_{x}" if i == 0 else f"cap{i}_{x}"} for i, (c, (n, a, k)) in enumerate(zip(codes, TEAMS))])

def competition(key, title, description, start, teams):
    cid = f"{key}-{x}"; ps = [f"{cid}-{i}" for i in range(len(PROBLEMS))]
    db.testcases.insert_many([{"problemId": p, "cases": CASES} for p in ps])
    db.competition.insert_one({"id": cid, "title": title, "description": description, "maxTeamSize": 3, "duration": 90, "freezeMinutes": 0,
        "status": "upcoming" if start > now else "active", "date": start.isoformat(), "teams": teams, "scoring": POINTS,
        "rules": ["Máximo 3 integrantes por equipo", "No se permite compartir código entre equipos", "Los fallos no restan puntos"],
        "problems": [{"id": p, "title": t, "difficulty": d, "statement": STATEMENT, "language_ids": [71]} for p, (t, d) in zip(ps, PROBLEMS)]})
    return cid, ps

def scores(cid, ps, minutes):
    order = [0] * len(ps)
    for i, (c, solved) in enumerate(zip(codes, SOLVED)):
        subs = []
        for k, j in enumerate(solved):
            order[j] += 1
            subs.append({"problem": ps[j], "status": "AC", "points": POINTS[PROBLEMS[j][1]], "time": int(minutes * 60 * (k + 1) / (len(solved) + 1)) + i * 37,
                         "order": order[j], "failures": (i + k) % 3 if i else 0, "solveTime": 240 + 61 * (i + k)})
        db.participations.insert_one({"competitionId": cid, "teamCode": c, "points": sum(s["points"] for s in subs), "submissions": subs})

live, ps = competition("vivo", "Copa Interna de Algoritmos 2026" if TAG == "manual" else f"Copa {TAG}", "Ronda clasificatoria del semestre. Cinco problemas, noventa minutos.", now - timedelta(minutes=35), codes)
scores(live, ps, 35)
competition("prox", "Maratón de Estructuras de Datos", "Pilas, colas, árboles y grafos por equipos.", now + timedelta(days=9), codes[3:6])
done, dps = competition("fin", "Reto de Bienvenida", "Primer contacto con la plataforma.", now - timedelta(days=20), codes)
scores(done, dps, 80)
db.maze_configs.insert_one({"competitionId": live, "startNodeId": "a", "goalNodeId": "f",
    "nodes": [{"id": n, "label": l, "x": px, "y": py} for n, l, px, py in [("a", "Inicio", 10, 50), ("b", "Bosque", 32, 22), ("c", "Cueva", 32, 78), ("d", "Puente", 58, 22), ("e", "Mina", 58, 78), ("f", "Meta", 88, 50)]],
    "doors": [{"id": str(i), "from_node": f, "to_node": t, "cost": k, "label": ""} for i, (f, t, k) in enumerate([("a", "b", 0), ("a", "c", 100), ("b", "d", 100), ("c", "e", 200), ("d", "f", 300), ("e", "f", 200)])]})
db.maze_progress.insert_one({"competitionId": live, "teamCode": codes[0], "currentNodeId": "b", "unlockedDoors": ["0"], "spentPoints": 0})
print(json.dumps({"live": live, "done": done, "pw": PW, "player": f"ana_{x}", "solo": f"solo_{x}", "admin": f"adm_{x}"}))
