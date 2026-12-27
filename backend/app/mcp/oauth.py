"""Autorización de agentes de IA: CodeArena como servidor OAuth 2.0.

El SDK pone los endpoints del protocolo; aquí están el almacenamiento y el paso en
que el administrador aprueba. Una conexión es un solo documento, así que revocarla
es borrarlo. De los tokens y códigos se guarda solo el hash."""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request
from mcp.server.auth.provider import (
    AccessToken, AuthorizationCode, AuthorizationParams, AuthorizeError, OAuthAuthorizationServerProvider,
    RefreshToken, RegistrationError, TokenError, construct_redirect_uri,
)
from mcp.shared.auth import InvalidRedirectUriError, OAuthClientInformationFull, OAuthToken
from pydantic import AnyUrl

from app.database import db
from app.mcp.config import MCP_URL, SITE_URL
from app.routes.auth import SECRET_KEY, require_admin

CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback"
_LOOPBACK = ("localhost", "127.0.0.1", "[::1]", "::1")

REQUEST_TTL = timedelta(minutes=10)
CODE_TTL = timedelta(minutes=5)
ACCESS_TTL = timedelta(hours=1)
REFRESH_TTL = timedelta(days=30)
UNUSED_CLIENT_TTL = timedelta(days=1)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _hash(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def _timestamp(value: datetime) -> int:
    return int(value.replace(tzinfo=timezone.utc).timestamp())


def _is_loopback(uri: str) -> bool:
    parsed = urlparse(uri)
    return parsed.scheme == "http" and parsed.hostname in _LOOPBACK


def _without_port(uri: str) -> str:
    parsed = urlparse(uri)
    return f"{parsed.scheme}://{parsed.hostname}{parsed.path}"


class Client(OAuthClientInformationFull):
    """Los clientes de escritorio abren un puerto distinto en cada sesión: en
    loopback el puerto no se compara (RFC 8252, sección 7.3)."""

    def validate_redirect_uri(self, redirect_uri: AnyUrl | None) -> AnyUrl:
        uri = str(redirect_uri or "")
        if _is_loopback(uri) and _without_port(uri) in {
            _without_port(str(u)) for u in self.redirect_uris or [] if _is_loopback(str(u))
        }:
            return redirect_uri
        if redirect_uri is not None and str(redirect_uri) not in {str(u) for u in self.redirect_uris or []}:
            raise InvalidRedirectUriError("El destino no está registrado para este cliente")
        return super().validate_redirect_uri(redirect_uri)


class Provider(OAuthAuthorizationServerProvider[AuthorizationCode, RefreshToken, AccessToken]):
    async def get_client(self, client_id: str) -> Client | None:
        doc = await db["mcp_clients"].find_one({"clientId": client_id})
        return Client.model_validate_json(doc["info"]) if doc else None

    async def register_client(self, client_info: OAuthClientInformationFull) -> None:
        uris = [str(u) for u in client_info.redirect_uris or []]
        if not uris or any(u != CLAUDE_CALLBACK and not _is_loopback(u) for u in uris):
            raise RegistrationError("invalid_redirect_uri", "Solo se admite Claude o un programa de tu propio equipo")
        # Siempre cliente público con PKCE: así no hay un secreto que guardar.
        client_info.client_secret = None
        client_info.client_secret_expires_at = None
        client_info.token_endpoint_auth_method = "none"
        await db["mcp_clients"].insert_one({
            "clientId": client_info.client_id, "info": client_info.model_dump_json(),
            "expiresAt": _now() + UNUSED_CLIENT_TTL,
        })

    async def authorize(self, client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
        if params.resource and params.resource.rstrip("/") != MCP_URL:
            raise AuthorizeError("invalid_target", "Este servidor solo autoriza el MCP de CodeArena")
        request_id = secrets.token_urlsafe(24)
        await db["mcp_requests"].insert_one({
            "requestId": request_id, "clientId": client.client_id, "clientName": client.client_name or "Sin nombre",
            "params": params.model_dump_json(), "expiresAt": _now() + REQUEST_TTL,
        })
        return f"{SITE_URL}/admin/connect?request={request_id}"

    # ─── Código de autorización ──────────────────────────────────────────────

    async def load_authorization_code(self, client, authorization_code: str) -> AuthorizationCode | None:
        doc = await db["mcp_codes"].find_one({"codeHash": _hash(authorization_code), "clientId": client.client_id})
        if not doc:
            return None
        params = AuthorizationParams.model_validate_json(doc["params"])
        return AuthorizationCode(
            code=authorization_code, scopes=[], expires_at=_timestamp(doc["expiresAt"]), client_id=doc["clientId"],
            code_challenge=params.code_challenge, redirect_uri=params.redirect_uri,
            redirect_uri_provided_explicitly=params.redirect_uri_provided_explicitly,
            resource=MCP_URL, subject=doc["userId"],
        )

    async def exchange_authorization_code(self, client, authorization_code: AuthorizationCode) -> OAuthToken:
        doc = await db["mcp_codes"].find_one_and_delete({"codeHash": _hash(authorization_code.code)})
        if not doc:
            raise TokenError("invalid_grant", "El código ya se usó")
        access, refresh, now = secrets.token_urlsafe(32), secrets.token_urlsafe(32), _now()
        await db["mcp_connections"].insert_one({
            "connectionId": secrets.token_hex(12), "userId": doc["userId"], "clientId": doc["clientId"],
            "clientName": doc["clientName"], "createdAt": now, "lastUsedAt": now, "expiresAt": now + REFRESH_TTL,
            "access": [{"hash": _hash(access), "expiresAt": now + ACCESS_TTL}],
            "refreshHash": _hash(refresh), "usedRefresh": [],
        })
        # El cliente ya está en uso: deja de caducar.
        await db["mcp_clients"].update_one({"clientId": doc["clientId"]}, {"$unset": {"expiresAt": ""}})
        return _token(access, refresh)

    # ─── Renovación ──────────────────────────────────────────────────────────

    async def load_refresh_token(self, client, refresh_token: str) -> RefreshToken | None:
        token_hash = _hash(refresh_token)
        doc = await db["mcp_connections"].find_one({
            "clientId": client.client_id, "$or": [{"refreshHash": token_hash}, {"usedRefresh": token_hash}],
        })
        if not doc:
            return None
        if doc["refreshHash"] != token_hash:
            await self._revoke_reused(token_hash)
            return None
        return RefreshToken(token=refresh_token, client_id=doc["clientId"], scopes=[],
                            expires_at=_timestamp(doc["expiresAt"]), resource=MCP_URL, subject=doc["userId"])

    async def _revoke_reused(self, token_hash: str) -> None:
        """Una credencial ya gastada solo reaparece si alguien la copió."""
        await db["mcp_connections"].delete_one({"usedRefresh": token_hash})

    async def exchange_refresh_token(self, client, refresh_token: RefreshToken, scopes: list[str]) -> OAuthToken:
        old, now = _hash(refresh_token.token), _now()
        access, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        renewed = await db["mcp_connections"].find_one_and_update({"refreshHash": old}, {
            "$set": {"refreshHash": _hash(refresh), "expiresAt": now + REFRESH_TTL},
            "$push": {
                "usedRefresh": {"$each": [old], "$slice": -200},
                # El acceso anterior sigue hasta vencer: puede haber llamadas en curso con él.
                "access": {"$each": [{"hash": _hash(access), "expiresAt": now + ACCESS_TTL}], "$slice": -5},
            },
        })
        if not renewed:
            await self._revoke_reused(old)
            raise TokenError("invalid_grant", "La credencial de renovación ya se usó")
        return _token(access, refresh)

    # ─── Acceso ──────────────────────────────────────────────────────────────

    async def load_access_token(self, token: str) -> AccessToken | None:
        now, token_hash = _now(), _hash(token)
        doc = await db["mcp_connections"].find_one({
            "access": {"$elemMatch": {"hash": token_hash, "expiresAt": {"$gt": now}}},
        })
        user = await db["users"].find_one({"_id": ObjectId(doc["userId"])}) if doc else None
        if not user or not user.get("is_admin"):
            return None
        await db["mcp_connections"].update_one(
            {"_id": doc["_id"], "lastUsedAt": {"$lt": now - timedelta(minutes=1)}}, {"$set": {"lastUsedAt": now}}
        )
        return AccessToken(
            token=token, client_id=doc["clientId"], scopes=[], resource=MCP_URL, subject=doc["userId"],
            claims={"connectionId": doc["connectionId"], "clientName": doc["clientName"], "username": user["username"]},
        )

    async def verify_token(self, token: str) -> AccessToken | None:
        return await self.load_access_token(token)

    async def revoke_token(self, token: AccessToken | RefreshToken) -> None:
        token_hash = _hash(token.token)
        await db["mcp_connections"].delete_one({"$or": [{"access.hash": token_hash}, {"refreshHash": token_hash}]})


def _token(access: str, refresh: str) -> OAuthToken:
    return OAuthToken(access_token=access, expires_in=int(ACCESS_TTL.total_seconds()), refresh_token=refresh)


# ─── Aprobación en el navegador ───────────────────────────────────────────────

def _cookie_name(request_id: str) -> str:
    return f"mcp_{request_id[:8]}"


def _cookie_value(request_id: str) -> str:
    return hmac.new(SECRET_KEY.encode(), f"mcp-request:{request_id}".encode(), hashlib.sha256).hexdigest()


class RememberBrowser:
    """Marca con una cookie el navegador que inició la solicitud: solo ese puede aprobarla."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        async def send_with_cookie(message):
            if message["type"] == "http.response.start":
                location = dict(message["headers"]).get(b"location", b"").decode()
                request_id = parse_qs(urlparse(location).query).get("request", [""])[0]
                if request_id and location.startswith(f"{SITE_URL}/admin/connect"):
                    secure = "; Secure" if SITE_URL.startswith("https://") else ""
                    cookie = (f"{_cookie_name(request_id)}={_cookie_value(request_id)}; Path=/; HttpOnly; "
                              f"SameSite=Lax; Max-Age={int(REQUEST_TTL.total_seconds())}{secure}")
                    message = {**message, "headers": [*message["headers"], (b"set-cookie", cookie.encode())]}
            await send(message)

        await self.app(scope, receive, send_with_cookie)


router = APIRouter()


async def _pending_request(request_id: str) -> dict:
    doc = await db["mcp_requests"].find_one({"requestId": request_id, "expiresAt": {"$gt": _now()}})
    if not doc:
        raise HTTPException(status_code=404, detail="La solicitud venció o ya se respondió. Vuelve a conectar desde Claude.")
    return doc


@router.get("/requests/{request_id}")
async def get_request(request_id: str, _admin: dict = Depends(require_admin)):
    doc = await _pending_request(request_id)
    redirect = AuthorizationParams.model_validate_json(doc["params"]).redirect_uri
    return {"clientName": doc["clientName"], "destination": redirect.host, "local": _is_loopback(str(redirect))}


async def _answer(request: Request, request_id: str) -> tuple[dict, AuthorizationParams]:
    doc = await _pending_request(request_id)
    if not hmac.compare_digest(request.cookies.get(_cookie_name(request_id), ""), _cookie_value(request_id)):
        raise HTTPException(status_code=403, detail="Esta solicitud empezó en otro navegador. Vuelve a conectar desde Claude.")
    if not (await db["mcp_requests"].delete_one({"requestId": request_id})).deleted_count:
        raise HTTPException(status_code=409, detail="La solicitud ya se respondió")
    return doc, AuthorizationParams.model_validate_json(doc["params"])


@router.post("/requests/{request_id}/approve")
async def approve(request_id: str, request: Request, admin: dict = Depends(require_admin)):
    doc, params = await _answer(request, request_id)
    code = secrets.token_urlsafe(32)
    await db["mcp_codes"].insert_one({
        "codeHash": _hash(code), "clientId": doc["clientId"], "clientName": doc["clientName"],
        "userId": admin["_id"], "params": doc["params"], "expiresAt": _now() + CODE_TTL,
    })
    return {"redirect": construct_redirect_uri(str(params.redirect_uri), code=code, state=params.state)}


@router.post("/requests/{request_id}/deny")
async def deny(request_id: str, request: Request, _admin: dict = Depends(require_admin)):
    _, params = await _answer(request, request_id)
    return {"redirect": construct_redirect_uri(str(params.redirect_uri), error="access_denied", state=params.state)}


@router.get("/connections")
async def list_connections(admin: dict = Depends(require_admin)):
    docs = await db["mcp_connections"].find(
        {"userId": admin["_id"]}, {"_id": 0, "connectionId": 1, "clientName": 1, "createdAt": 1, "lastUsedAt": 1}
    ).sort("lastUsedAt", -1).to_list(100)
    for doc in docs:
        doc.update({k: doc[k].replace(tzinfo=timezone.utc) for k in ("createdAt", "lastUsedAt")})
    return {"url": MCP_URL, "list": docs}


@router.delete("/connections/{connection_id}")
async def revoke_connection(connection_id: str, admin: dict = Depends(require_admin)):
    result = await db["mcp_connections"].delete_one({"connectionId": connection_id, "userId": admin["_id"]})
    if not result.deleted_count:
        raise HTTPException(status_code=404, detail="Esa conexión ya no existe")
    return {"message": "Conexión revocada"}


@router.get("/activity")
async def activity(_admin: dict = Depends(require_admin)):
    from app.mcp.audit import recent_actions
    return {"list": await recent_actions()}
