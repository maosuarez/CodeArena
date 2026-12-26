"""Congela MQTT y Mongo (docker pause) para medir cómo degrada el backend."""
import subprocess, time, httpx, pymongo
from e2e_seed import seed
def dk(a, s): subprocess.run(["docker", a, f"codearena-qa-{s}-1"], check=True, capture_output=True)
def t(f):
    a = time.time()
    try: r = f(); return f"{r.status_code} en {time.time()-a:.1f}s {r.text[:90]}"
    except Exception as e: return f"{type(e).__name__} en {time.time()-a:.1f}s"
d = seed(); A = "http://127.0.0.1:8000"; c = httpx.Client(base_url=A, timeout=90)
tok = c.post("/auth/login", data={"username": d["p1"], "password": d["pw"]}).json()["access_token"]; h = {"Authorization": "Bearer " + tok}
sub = lambda i: c.post(f"/competition/submission/{d['comp']}/{d['probs'][i]}", headers=h, json={"source_code": d["sol"], "language_id": 71})
print("envío normal:          ", t(lambda: sub(0)))
dk("pause", "mqtt")
try: print("envío con MQTT colgado:", t(lambda: sub(1)))
finally: dk("unpause", "mqtt")
dk("pause", "mongo")
try:
    print("/health con Mongo caído:", t(lambda: c.get("/health")))
    print("lista con Mongo caído:  ", t(lambda: c.get("/competition/all")))
finally: dk("unpause", "mongo")
time.sleep(2); print("lista tras recuperar:   ", t(lambda: c.get("/competition/all")))
