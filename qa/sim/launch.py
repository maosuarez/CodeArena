"""Arranca el backend real apuntando a servicios locales sin TLS (el código exige https/wss)."""
import os, sys
sys.path.insert(0, sys.argv[1])
os.environ.update(MONGO_URL="mongodb://127.0.0.1:27018", MONGO_DB=os.getenv("MONGO_DB", "codearena_audit"), SECRET_KEY="audit", JUDGE0_API_KEY="x",
  ADMIN_INITIAL_PASSWORD="password", MQTT_HOST=os.getenv("MQTT_HOST","127.0.0.1"), MQTT_WS_PORT=os.getenv("MQTT_WS_PORT","18084"),
  MONGO_TIMEOUT_MS="3000", MCP_ENABLED="1", PUBLIC_BASE_URL="http://127.0.0.1:3000", PUBLIC_API_URL=f"http://127.0.0.1:{sys.argv[2]}")
import app.services.judge0 as j; j.JUDGE0_API_URL = "http://127.0.0.1:18090"
import app.services.websocket_manager as w; w._tls_context = None
import logging; logging.basicConfig(level="INFO")
from app.main import app
import uvicorn; uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[2]))
