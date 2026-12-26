import asyncio
import json
import logging
import os
import ssl
import aiomqtt

from app.services.public_view import hide_team_codes, public_team_id
from app.services.schedule import freeze_cutoff

logger = logging.getLogger(__name__)

MQTT_HOST = os.getenv("MQTT_HOST", "localhost")
MQTT_WS_PORT = int(os.getenv("MQTT_WS_PORT", "443"))
MQTT_WS_PATH = os.getenv("MQTT_WS_PATH", "/mqtt")
MQTT_USERNAME = os.getenv("MQTT_USERNAME")
MQTT_PASSWORD = os.getenv("MQTT_PASSWORD")
MQTT_TOPIC_PREFIX = os.getenv("MQTT_TOPIC_PREFIX", "code-arena")

# Tope por mensaje. Publicar abre una conexión nueva, y con el broker colgado eso
# retendría la respuesta varios segundos. Lo que se pierda lo recupera el sondeo
# del frontend.
MQTT_PUBLISH_TIMEOUT = int(os.getenv("MQTT_PUBLISH_TIMEOUT_MS", "400")) / 1000

# Contexto TLS reutilizable para wss://
_tls_context = ssl.create_default_context()


class MQTTManager:
    async def _publish(self, topic: str, message: dict):
        try:
            async with asyncio.timeout(MQTT_PUBLISH_TIMEOUT), aiomqtt.Client(
                hostname=MQTT_HOST,
                port=MQTT_WS_PORT,
                transport="websockets",
                websocket_path=MQTT_WS_PATH,
                websocket_headers={"Host": MQTT_HOST},
                tls_context=_tls_context,
                username=MQTT_USERNAME,
                password=MQTT_PASSWORD,
            ) as client:
                await client.publish(topic, json.dumps(hide_team_codes(message)), qos=1)
            logger.info("MQTT publicado en %s", topic)
        except TimeoutError:
            logger.warning("MQTT no respondió a tiempo (topic=%s)", topic)
        except Exception:
            # No bloquear la petición HTTP si MQTT no está disponible, pero
            # dejar rastro: sin esto un fallo de credenciales es invisible —
            # el navegador conecta, no llega nada y no hay nada que mirar.
            logger.exception("Fallo publicando en MQTT (topic=%s)", topic)

    async def broadcast(self, competition_id: str, message: dict):
        await self._publish(f"{MQTT_TOPIC_PREFIX}/ranking/{competition_id}", message)

    async def broadcast_team(self, team_code: str, message: dict):
        """Eventos dirigidos a todos los miembros de un equipo (p.ej. inscripción a una competencia),
        independientes de cualquier competencia/topic específico. El topic usa el
        id público: el navegador comparte credenciales, así que cualquiera podría
        listar los topics con un wildcard."""
        await self._publish(f"{MQTT_TOPIC_PREFIX}/team/{public_team_id(team_code)}", message)

    async def announce(self, competition: dict, team_code: str, message: dict):
        """Avance de un equipo. Con el ranking congelado solo se avisa a ese equipo
        de que hay novedades, sin contenido: cualquiera puede escuchar el canal."""
        if freeze_cutoff(competition) is None:
            await self.broadcast(competition["id"], message)
        else:
            await self.broadcast_team(team_code, {"event": "refresh", "data": {"competitionId": competition["id"]}})


manager = MQTTManager()
