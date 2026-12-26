# QA de Code Arena

Stack desechable para probar la aplicación real contra servicios simulados. Todo vive en esta carpeta.

| Comando | Qué hace |
|---|---|
| `qa/up.sh --build` | Compila el frontend y levanta todo (sin `--build` reutiliza la última compilación) |
| `backend/.venv/bin/python qa/probes/probe.py` | Reglas de negocio y carga |
| `backend/.venv/bin/python qa/probes/event.py` | Evento de 20 equipos con fallos y podio con el ranking congelado |
| `backend/.venv/bin/python qa/probes/outages.py` | Congela MQTT y Mongo para ver cómo responde |
| `cd qa && npm i && npm run browsers && npm test` | Navegador con Playwright |
| `cd qa && npm run shots` | Capturas por tema; falla si algún texto no llega a contraste AA, en `qa/artifacts/tema/` |
| `qa/down.sh` | Apaga todo y borra los datos |
| `qa/down.sh --purge` | Además borra navegador, dependencias, logs y capturas |

- **Real:** backend, frontend, MongoDB 7 (en memoria) y broker EMQX.
- **Simulado:** Judge0. `sim/fake_judge.py` ejecuta solo Python y **sin aislamiento**: úsalo solo con código propio.
- El límite de login es de 10 por minuto: espera un minuto entre ejecuciones, o reinicia `qa-api`.
- `--build` deja en `frontend/.next` una compilación que apunta al broker de QA. Recompila antes de usarla para otra cosa.

Puertos (solo 127.0.0.1): 3000 web, 8000 API, 18084 MQTT, 18090 juez, 27018 Mongo.
