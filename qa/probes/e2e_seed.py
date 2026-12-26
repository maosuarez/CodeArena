"""Siembra una competencia activa con 2 equipos y un usuario sin equipo; imprime JSON.

Argumento opcional: JSON con campos que reemplazan los de la competencia, más
`minutesAgo` (hace cuánto empezó; dura 60 min)."""
import json, sys, uuid
from datetime import datetime, timedelta, timezone
import pymongo
from passlib.hash import bcrypt
def seed(minutesAgo=5, **overrides):
    db = pymongo.MongoClient("mongodb://127.0.0.1:27018")["codearena_audit"]
    pw = "clave1234"; hp = bcrypt.using(rounds=10).hash(pw); x = uuid.uuid4().hex[:5]; now = datetime.now(timezone.utc)
    code = lambda: "".join(chr(65 + b % 26) for b in uuid.uuid4().bytes[:6]); t1, t2 = code(), code()
    for n, t, a in [("p1", t1, 0), ("p2", t1, 0), ("r1", t2, 0), ("solo", "", 0), ("adm", "", 1)]:
        db.users.insert_one({"username": f"{n}_{x}", "email": f"{n}_{x}@x.co", "password": hp, "teamCode": t, "is_admin": bool(a)})
    for t, n, m in [(t1, "Quetzales", 2), (t2, "Jaguares", 1)]:
        db.teams.insert_one({"code": t, "teamName": f"{n} {x}", "avatar": "🚀", "color": "blue", "maxMembers": 3, "currentMembers": m, "points": 0, "submissions": [], "creatorUsername": f"p1_{x}"})
    ps = [f"{x}-{i}" for i in range(3)]
    for i, p in enumerate(ps): db.testcases.insert_one({"problemId": p, "cases": [{"input": "1 2", "expected": "3"}, {"input": "5 5", "expected": "10"}]})
    cid = f"c-{x}"
    db.competition.insert_one({"id": cid, "title": f"Copa QA {x}", "description": "QA", "maxTeamSize": 3, "status": "active", "duration": 60,
        "date": (now - timedelta(minutes=minutesAgo)).isoformat(), "teams": [t1, t2], "rules": ["Una regla"], "scoring": {"easy": 100, "medium": 200, "hard": 300},
        "problems": [{"id": p, "title": f"Suma {i}", "difficulty": d, "statement": "Lee dos enteros y escribe su suma.", "language_ids": [71]} for i, (p, d) in enumerate(zip(ps, ["easy", "medium", "hard"]))], **overrides})
    # Asequible, cara y ya abierta por t1, para ver los tres estados.
    db.maze_configs.insert_one({"competitionId": cid, "startNodeId": "a", "goalNodeId": "d",
        "nodes": [{"id": n, "label": l, "x": x, "y": y} for n, l, x, y in [("a", "Inicio", 15, 50), ("b", "Bosque", 45, 25), ("c", "Cueva", 45, 75), ("d", "Meta", 85, 50)]],
        "doors": [{"id": i, "from_node": f, "to_node": t, "cost": k, "label": ""} for i, f, t, k in [("1", "a", "b", 0), ("2", "a", "c", 100), ("3", "b", "d", 0), ("4", "c", "d", 100)]]})
    db.maze_progress.insert_one({"competitionId": cid, "teamCode": t1, "currentNodeId": "b", "unlockedDoors": ["1"], "spentPoints": 0})
    return {"comp": cid, "title": f"Copa QA {x}", "probs": ps, "pw": pw, "sol": "a,b=map(int,input().split());print(a+b)", "t1": t1, "t2": t2, **{n: f"{n}_{x}" for n in ("p1", "p2", "r1", "solo", "adm")}}
if __name__ == "__main__": print(json.dumps(seed(**json.loads(sys.argv[1] if len(sys.argv) > 1 else "{}"))))
