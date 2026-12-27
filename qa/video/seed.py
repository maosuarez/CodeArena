"""Siembra el evento que se graba para el video, en su propia base (codearena_video),
e imprime JSON con ids, sesiones y soluciones. Borra la siembra anterior."""
import json
from datetime import datetime, timedelta, timezone
import pymongo
from jose import jwt
from passlib.hash import bcrypt

mongo = pymongo.MongoClient("mongodb://127.0.0.1:27018"); db = mongo["codearena_video"]
for name in db.list_collection_names():
    db[name].delete_many({})  # sin borrar la base: perdería los índices que creó el backend
now = datetime.now(timezone.utc); hp = bcrypt.using(rounds=8).hash("clave1234")
case = lambda i, o, s=False: {"input": i, "expected": o, "sample": s}
PROBLEMS = [
    ("Suma de dos números", "easy", "Lee dos enteros a y b, e imprime su suma.\n\nEntrada\nUna línea con a y b.\n\nSalida\nLa suma.",
     [case("1 2", "3", True), case("10 -4", "6", True), case("99999 1", "100000")], "a, b = map(int, input().split())\nprint(a + b)"),
    ("Palíndromos", "easy", "Decide si una palabra se lee igual al derecho y al revés.\n\nEntrada\nUna palabra en minúsculas.\n\nSalida\nSI o NO.",
     [case("reconocer", "SI", True), case("arena", "NO", True), case("oso", "SI")], "s = input()\nprint('SI' if s == s[::-1] else 'NO')"),
    ("Paréntesis balanceados", "medium", "Una expresión está balanceada si cada símbolo que abre se cierra en el orden correcto.\n\nEntrada\nUna línea con los símbolos ( ) [ ] { }.\n\nSalida\nSI está balanceada, o NO.",
     [case("([]{})", "SI", True), case("([)]", "NO", True), case("((", "NO"), case("]", "NO"), case("{[()()]}", "SI")],
     'pares = {")": "(", "]": "[", "}": "{"}\npila = []\nfor c in input():\n    if c in pares and pila[-1:] == [pares[c]]:\n        pila.pop()\n    else:\n        pila.append(c)\nprint("NO" if pila else "SI")'),
    ("Ruta más corta en la grilla", "medium", "Encuentra el mínimo de pasos entre dos esquinas de una grilla de n × m.\n\nEntrada\nn y m.\n\nSalida\nEl mínimo de pasos.",
     [case("3 3", "4", True), case("1 5", "4")], "n, m = map(int, input().split())\nprint(n + m - 2)"),
    ("Subsecuencia creciente máxima", "hard", "Halla el largo de la subsecuencia estrictamente creciente más larga.\n\nEntrada\nUna línea con enteros.\n\nSalida\nEl largo.",
     [case("3 1 4 1 5 9", "4", True), case("5 4 3", "1")], "from bisect import bisect_left\nt = []\nfor x in map(int, input().split()):\n    i = bisect_left(t, x); t[i:i+1] = [x]\nprint(len(t))"),
]
POINTS = {"easy": 100, "medium": 200, "hard": 300}
TEAMS = [("Null Pointers", "💎", "purple", [0, 1, 2]), ("Jaguares", "⚡", "green", [0, 3]), ("Big O No", "🎯", "orange", [0, 1]),
         ("Byte Me", "🎮", "pink", [1]), ("Los Recursivos", "🔥", "red", [0])]

def user(name, team="", admin=False):
    r = db.users.insert_one({"username": name, "email": f"{name}@x.co", "password": hp, "teamCode": team, "is_admin": admin})
    return jwt.encode({"sub": f"{name}@x.co", "id": str(r.inserted_id), "exp": int((now + timedelta(hours=2)).timestamp())}, "audit", algorithm="HS256")
def team(code, name, avatar, color, creator, members=1):
    db.teams.insert_one({"code": code, "teamName": name, "avatar": avatar, "color": color, "maxMembers": 3, "currentMembers": members, "points": 0, "submissions": [], "creatorUsername": creator})
def competition(cid, title, description, start, teams, **extra):
    ids = [f"{cid}-{i}" for i in range(len(PROBLEMS))]
    db.testcases.insert_many([{"problemId": p, "cases": x[3]} for p, x in zip(ids, PROBLEMS)])
    db.competition.insert_one({"id": cid, "title": title, "description": description, "maxTeamSize": 3, "duration": 90, "freezeMinutes": 0,
        "status": "upcoming" if start > now else "active", "date": start.isoformat(), "teams": teams, "scoring": POINTS,
        "rules": ["Máximo 3 integrantes por equipo", "No se permite compartir código entre equipos"],
        "problems": [{"id": p, "title": t, "difficulty": d, "statement": s, "language_ids": [71]} for p, (t, d, s, _, _) in zip(ids, PROBLEMS)], **extra})
    return ids
def solved(cid, code, plan):
    """plan: (problema, minuto en que se resolvió)"""
    subs = [{"problem": f"{cid}-{i}", "status": "AC", "points": POINTS[PROBLEMS[i][1]], "time": int(m * 60), "order": 1, "failures": 0, "solveTime": 200 + 47 * i} for i, m in plan]
    db.participations.insert_one({"competitionId": cid, "teamCode": code, "points": sum(s["points"] for s in subs), "submissions": subs})

codes = [f"RIVAL{chr(65 + i)}" for i in range(len(TEAMS))]
tokens = {"admin": user("profe", admin=True), "luis": user("luis"), "ana": user("ana")}
rivals = []
for i, (c, (n, a, k, _)) in enumerate(zip(codes, TEAMS)):
    team(c, n, a, k, f"cap{i}"); rivals.append(user(f"cap{i}", c))
live = "copa-2026"
ps = competition(live, "Copa de Algoritmos 2026", "Cinco problemas, noventa minutos y un laberinto.", now - timedelta(minutes=28), codes)
for c, t in zip(codes, TEAMS):
    solved(live, c, [(j, 6 + 5 * n + codes.index(c)) for n, j in enumerate(t[3])])
competition("maraton", "Maratón de Estructuras de Datos", "Pilas, colas, árboles y grafos por equipos.", now + timedelta(days=9), codes[:3])

# La final: terminó con el ranking congelado y espera la premiación.
team("FINALQ", "Quetzales", "🚀", "blue", "ana")
final = "final-2026"
competition(final, "Gran Final CodeArena", "La última ronda.", now - timedelta(minutes=91), ["FINALQ", *codes], freezeMinutes=30)
solved(final, "FINALQ", [(0, 9), (2, 31), (1, 64), (3, 72), (4, 86)])
for c, plan in zip(codes, [[(0, 7), (1, 18), (2, 40), (3, 55)], [(0, 11), (4, 52), (3, 80)], [(1, 15), (2, 47)], [(0, 21), (1, 44)], [(0, 33)]]):
    solved(final, c, plan)
print(json.dumps({"live": live, "final": final, "problems": ps, "solutions": [p[4] for p in PROBLEMS], "titles": [p[0] for p in PROBLEMS], "tokens": tokens, "rivals": rivals}))
