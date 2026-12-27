import asyncio
import os
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from app.routes import auth, competition, users, teams, ranking, maze, problems
from fastapi.middleware.cors import CORSMiddleware
from app.database import db, ensure_indexes
from app.routes.auth import REFRESH_HEADER, get_password_hash
from app.limiter import limiter
from app.services.validation_messages import spanish_detail
from app.mcp.server import install as install_mcp
from slowapi.errors import RateLimitExceeded
from dotenv import load_dotenv

load_dotenv()
logger = logging.getLogger(__name__)
# ─── Security headers injected on every response ──────────────────────────────

_SECURITY_HEADERS = {
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    # This is a JSON API — no HTML is served, so a tight CSP is safe.
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
}


async def seed_admin():
    admin_password = os.getenv("ADMIN_INITIAL_PASSWORD")
    if not admin_password:
        logger.warning(
            "ADMIN_INITIAL_PASSWORD is not set — skipping admin seed. "
            "Set this env var on first deploy to create the admin account."
        )
        return
    await db["users"].update_one(
        {"email": "admin@codearena.local"},
        {
            "$setOnInsert": {
                "username": "admin",
                "email": "admin@codearena.local",
                "password": get_password_hash(admin_password),
                "is_admin": True,
                "teamCode": None,
            }
        },
        upsert=True,
    )

@asynccontextmanager
async def lifespan(app: FastAPI):
    # En serverless el arranque corre en cada cold start, y una excepción aquí
    # no falla una petición: mata la función entera y deja el backend completo
    # devolviendo FUNCTION_INVOCATION_FAILED. La preparación de la base se hace
    # fuera del proceso, con backend/scripts/bootstrap_db.py.
    if os.getenv("VERCEL"):
        logger.info("Entorno Vercel: se omite la preparación de la base en el arranque.")
        yield
        return

    try:
        await ensure_indexes()
        await seed_admin()
    except Exception:
        logger.exception(
            "Falló la preparación de la base en el arranque. El backend sigue "
            "levantado; ejecuta scripts/bootstrap_db.py para dejarla lista."
        )
    yield

app = FastAPI(title="Competencias Universitarias - Backend", lifespan=lifespan)

# ─── Rate limiter ──────────────────────────────────────────────────────────────

app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
async def rate_limited(_request: Request, _exc: RateLimitExceeded):
    return JSONResponse({"detail": "Demasiadas peticiones. Espera un momento y vuelve a intentarlo."}, status_code=429)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, exc: RequestValidationError):
    return JSONResponse({"detail": spanish_detail(exc.errors())}, status_code=422)



# ─── CORS ─────────────────────────────────────────────────────────────────────

_cors_env = os.getenv("CORS_ORIGINS", "")
origins = [o.strip() for o in _cors_env.split(",") if o.strip()] or [
    "https://code-arena-cegpgwdrfnfybufp.eastus2-01.azurewebsites.net",
    "http://localhost:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[REFRESH_HEADER],
)

# ─── Security headers middleware ───────────────────────────────────────────────

# Como ASGI directo y no con @app.middleware("http"), que envuelve cada petición
# en tareas adicionales y se nota con un aula entera consultando a la vez.
class SecurityHeadersMiddleware:
    _raw = [(k.lower().encode(), v.encode()) for k, v in _SECURITY_HEADERS.items()]

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                message = {**message, "headers": [*message.get("headers", []), *self._raw]}
            await send(message)

        await self.app(scope, receive, send_with_headers if scope["type"] == "http" else send)


app.add_middleware(SecurityHeadersMiddleware)

# ─── Strip the public API prefix forwarded by the Vercel service rewrite ───────
# In production the browser calls /api/backend/*, and Vercel forwards the path to
# this function unchanged — the vercel.json `request.path` transform is not
# reliably applied on the current platform version, so every route 404'd. The
# routers are mounted at the root (/auth, /competition, ...), so normalise the
# path here instead. No-op for local and docker-proxied requests, which never
# carry the prefix. Registered last so it is the outermost middleware and the
# rate limiter, CORS and router all see the corrected path.
_API_PREFIX = os.getenv("API_PATH_PREFIX", "/api/backend").rstrip("/")


class StripPrefixMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if scope["type"] == "http" and _API_PREFIX and (path == _API_PREFIX or path.startswith(_API_PREFIX + "/")):
            stripped = path[len(_API_PREFIX):] or "/"
            scope = {**scope, "path": stripped, "raw_path": stripped.encode("utf-8")}
        await self.app(scope, receive, send)


app.add_middleware(StripPrefixMiddleware)

# ─── Routers ──────────────────────────────────────────────────────────────────

app.include_router(auth.router, prefix="/auth", tags=["Auth"])
app.include_router(users.router, prefix="/users", tags=["Users"])
app.include_router(teams.router, prefix="/teams", tags=["Teams"])
app.include_router(ranking.router, prefix="/ranking", tags=["Ranking"])
app.include_router(competition.router, prefix="/competition", tags=["Competition"])
app.include_router(maze.router, prefix="/maze", tags=["Maze"])
app.include_router(problems.router, prefix="/problems", tags=["Problems"])
install_mcp(app)

@app.get("/")
def root():
    return {"message": "Bienvenido a la API de Competencias Universitarias"}

@app.get("/health")
async def health():
    try:
        await asyncio.wait_for(db.command("ping"), timeout=2)
    except Exception:
        logger.warning("/health: la base de datos no responde")
        return JSONResponse({"status": "unavailable", "database": "down"}, status_code=503)
    return {"status": "ok"}
