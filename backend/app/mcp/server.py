"""Servidor MCP de administración, montado en la misma aplicación.

Cada petición crea y cierra su propio gestor de sesiones: en serverless no hay
`lifespan` fiable ni memoria compartida entre instancias."""
import logging

from fastapi import FastAPI
from mcp.server.auth.middleware.auth_context import AuthContextMiddleware
from mcp.server.auth.middleware.bearer_auth import BearerAuthBackend, RequireAuthMiddleware
from mcp.server.auth.routes import build_resource_metadata_url, create_auth_routes, create_protected_resource_routes
from mcp.server.auth.settings import ClientRegistrationOptions, RevocationOptions
from mcp.server.streamable_http_manager import StreamableHTTPSessionManager
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import AnyHttpUrl
from starlette.middleware.authentication import AuthenticationMiddleware
from starlette.responses import JSONResponse
from starlette.routing import Route

from app.mcp import oauth
from app.mcp.config import API_HOST, API_PATH, API_URL, MCP_URL, SITE_URL, is_enabled
from app.mcp.tools import server
from app.routes.auth import LOGIN_FAILURES_PER_MINUTE, _count_login_attempt

logger = logging.getLogger(__name__)


class McpEndpoint:
    async def __call__(self, scope, receive, send):
        manager = StreamableHTTPSessionManager(
            app=server._lowlevel_server, json_response=True, stateless=True,
            # El token ya es obligatorio, así que el Origin no aporta nada.
            security_settings=TransportSecuritySettings(allowed_hosts=[API_HOST], validate_origin=False),
        )
        async with manager.run():
            await manager.handle_request(scope, receive, send)


class LimitRegistrations:
    """El registro de clientes es público por protocolo: se acota por IP."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        headers = dict(scope["headers"])
        ip = headers.get(b"x-real-ip", b"").decode() or (scope.get("client") or ("desconocida",))[0]
        if scope["method"] == "POST" and await _count_login_attempt(f"mcp-register:{ip}") > LOGIN_FAILURES_PER_MINUTE:
            response = JSONResponse({"error": "temporarily_unavailable"}, 429, {"Retry-After": "60"})
            return await response(scope, receive, send)
        await self.app(scope, receive, send)


def install(app: FastAPI) -> None:
    """Añade el servidor MCP y su autorización, si está activado."""
    if not is_enabled():
        return
    if not SITE_URL:
        logger.error("MCP_ENABLED está activo sin PUBLIC_BASE_URL: el servidor MCP no se instala.")
        return

    provider, issuer, resource = oauth.Provider(), AnyHttpUrl(API_URL), AnyHttpUrl(MCP_URL)
    wrappers = {"/authorize": oauth.RememberBrowser, "/register": LimitRegistrations}
    routes = [
        *create_auth_routes(
            provider, issuer,
            client_registration_options=ClientRegistrationOptions(enabled=True),
            revocation_options=RevocationOptions(enabled=True),
        ),
        *create_protected_resource_routes(resource, [issuer], resource_name="CodeArena"),
    ]
    for route in routes:
        endpoint = wrappers.get(route.path, lambda inner: inner)(route.app)
        app.router.routes.append(Route(route.path, endpoint=endpoint, methods=route.methods))
        # RFC 8414: con el emisor bajo una ruta, sus metadatos la llevan al final.
        if route.path == "/.well-known/oauth-authorization-server" and API_PATH:
            app.router.routes.append(Route(route.path + API_PATH, endpoint=endpoint, methods=route.methods))

    protected = RequireAuthMiddleware(McpEndpoint(), [], build_resource_metadata_url(resource))
    app.router.routes.append(Route("/mcp", endpoint=AuthenticationMiddleware(
        AuthContextMiddleware(protected), backend=BearerAuthBackend(provider, resource_server_url=resource),
    )))
    app.include_router(oauth.router, prefix="/agents", tags=["Agents"])
