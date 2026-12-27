"""Direcciones públicas del servidor MCP. No se deducen de la cabecera Host."""
import os
from urllib.parse import urlparse

SITE_URL = os.getenv("PUBLIC_BASE_URL", "").rstrip("/")
# Dónde responde el backend visto desde fuera; en Vercel, bajo el mismo dominio.
API_URL = (os.getenv("PUBLIC_API_URL") or f"{SITE_URL}/api/backend").rstrip("/")
MCP_URL = f"{API_URL}/mcp"
API_HOST = urlparse(API_URL).netloc
API_PATH = urlparse(API_URL).path


def is_enabled() -> bool:
    return os.getenv("MCP_ENABLED", "").lower() in ("1", "true")
