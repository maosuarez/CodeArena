"""Borra de la base de prueba las competencias que dejaron las pruebas automáticas,
para que el inicio no se llene. No toca las sembradas a mano ("manual")."""
import pymongo
db = pymongo.MongoClient("mongodb://127.0.0.1:27018")["codearena_audit"]
ids = [c["id"] for c in db.competition.find({"$or": [{"id": {"$regex": r"^c-[0-9a-f]{5}$"}, "title": {"$regex": "^Copa QA "}}, {"id": {"$regex": "^(vivo|prox|fin)-(e2e|vistas)"}}]}, {"id": 1})]
db.competition.delete_many({"id": {"$in": ids}})
for name in ("maze_configs", "maze_progress", "participations"):
    db[name].delete_many({"competitionId": {"$in": ids}})
print(len(ids))
