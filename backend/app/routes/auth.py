# ─── Importaciones ─────────────────────────────────────────────────────────────
import asyncio
import os
from datetime import datetime, timedelta, timezone
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status, Form
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt, ExpiredSignatureError
from passlib.context import CryptContext
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from app.database import db
from app.limiter import limiter

# ─── Configuración de Seguridad ────────────────────────────────────────────────
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY environment variable is not set")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 120
# Cabecera con la que se entrega un token nuevo a quien sigue activo.
REFRESH_HEADER = "X-Refresh-Token"
LOGIN_FAILURES_PER_MINUTE = 10

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

router = APIRouter()

# ─── Utilidades ────────────────────────────────────────────────────────────────

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

async def verify_password_async(plain_password: str, hashed_password: str) -> bool:
    """bcrypt tarda ~0,25 s de CPU: en un hilo, para no congelar a los demás."""
    return await asyncio.to_thread(verify_password, plain_password, hashed_password)

async def get_password_hash_async(password: str) -> str:
    return await asyncio.to_thread(get_password_hash, password)

def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

# ─── Endpoint de Login ─────────────────────────────────────────────────────────

async def _count_login_attempt(username: str) -> int:
    """Intentos sobre esta cuenta en el último minuto, incluido este. Se cuenta por
    cuenta y no por IP porque un aula entera comparte la misma."""
    now = datetime.now(timezone.utc)
    fresh = {"$gt": ["$expiresAt", now]}
    for _ in range(2):
        try:
            doc = await db["login_attempts"].find_one_and_update(
                {"username": username},
                [{"$set": {
                    "count": {"$cond": [fresh, {"$add": ["$count", 1]}, 1]},
                    "expiresAt": {"$cond": [fresh, "$expiresAt", now + timedelta(minutes=1)]},
                }}],
                upsert=True, return_document=ReturnDocument.AFTER,
            )
            return doc["count"]
        except DuplicateKeyError:
            continue  # Dos primeros intentos a la vez: el segundo ya encuentra el documento.
    return LOGIN_FAILURES_PER_MINUTE + 1


@router.post("/login")
@limiter.limit("600/10 minutes")
async def login(request: Request, username: str = Form(...), password: str = Form(...)):
    if await _count_login_attempt(username) > LOGIN_FAILURES_PER_MINUTE:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiados intentos con esta cuenta. Espera un minuto y vuelve a intentarlo.",
        )
    user = await db["users"].find_one({"username": username})
    if not user or not await verify_password_async(password, user.get("password", "")):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario o contraseña incorrectos")
    await db["login_attempts"].delete_one({"username": username})

    token_data = {
        "sub": user["email"],
        "id": str(user["_id"]),
        "exp": int((datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp())
    }
    access_token = jwt.encode(token_data, SECRET_KEY, algorithm=ALGORITHM)

    return JSONResponse({
        "access_token": access_token,
        "token_type": "bearer",
        "teamCode": user.get("teamCode", None)
    })

# ─── Dependencia para obtener usuario actual ───────────────────────────────────

async def get_current_user(response: Response, token: str = Depends(oauth2_scheme)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token inválido o expirado",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("id")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Id no encontrado",
                headers={"WWW-Authenticate": "Bearer"},
            )
    except ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token expirado",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except JWTError:
        raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token inválido",
        headers={"WWW-Authenticate": "Bearer"},
    )

    user = await db["users"].find_one({"_id": ObjectId(user_id)})
    if not user:
        raise credentials_exception

    # Renovación deslizante: a quien sigue activo se le entrega un token nuevo
    # cuando al suyo le queda menos de la mitad.
    remaining = payload["exp"] - datetime.now(timezone.utc).timestamp()
    if remaining < ACCESS_TOKEN_EXPIRE_MINUTES * 60 / 2:
        response.headers[REFRESH_HEADER] = create_access_token({"sub": user["email"], "id": user_id})

    user["_id"] = str(user["_id"])
    return user

# ─── Admin guard dependency ────────────────────────────────────────────────────

async def require_admin(current_user: dict = Depends(get_current_user)):
    if not current_user.get("is_admin", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acceso restringido a administradores",
        )
    return current_user


async def require_player(current_user: dict = Depends(get_current_user)):
    """Quien administra ve enunciados y ranking real: no compite."""
    if current_user.get("is_admin", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Una cuenta de administrador no puede participar en competencias",
        )
    return current_user

# ---------------------- verify_token ------------------------------------

@router.get("/verify")
async def verify_token(current_user: dict = Depends(get_current_user)):
    current_user.pop("password", None)
    return {
        "id": current_user.get("_id"),
        "username": current_user.get("username"),
        "email": current_user.get("email"),
        "teamCode": current_user.get("teamCode", None),
        "is_admin": current_user.get("is_admin", False),
    }

