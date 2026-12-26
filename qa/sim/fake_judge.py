"""Juez simulado con el contrato de Judge0; ejecuta Python localmente. DELAY por env/archivo."""
import base64, subprocess, sys, os, asyncio
from fastapi import FastAPI, Request
app = FastAPI(); stats = {"n": 0}
D = os.path.join(os.path.dirname(__file__), "judge_delay")
def delay(): 
    try: return float(open(D).read())
    except Exception: return 0
d = lambda s: base64.b64decode(s or "").decode()
@app.post("/submissions")
async def sub(r: Request):
    p = await r.json(); stats["n"] += 1
    await asyncio.sleep(delay())
    def run():
        try:
            return subprocess.run([sys.executable, "-I", "-c", d(p["source_code"])], input=d(p["stdin"]), capture_output=True, text=True, timeout=p["cpu_time_limit"])
        except subprocess.TimeoutExpired: return None
    o = await asyncio.to_thread(run)
    if o is None: return {"status": {"id": 5, "description": "Time Limit Exceeded"}}
    if o.returncode: return {"status": {"id": 11, "description": "Runtime Error (NZEC)"}, "stdout": base64.b64encode(o.stdout.encode()).decode(), "stderr": base64.b64encode(o.stderr.encode()).decode()}
    ok = o.stdout.strip() == d(p["expected_output"]).strip()
    return {"status": {"id": 3 if ok else 4, "description": "Accepted" if ok else "Wrong Answer"}, "stdout": base64.b64encode(o.stdout.encode()).decode()}
@app.get("/stats")
def s(): return stats
