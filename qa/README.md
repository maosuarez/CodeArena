# QA de Code Arena

Stack desechable para probar la aplicación real contra servicios simulados. Todo vive en esta carpeta.

| Comando | Qué hace |
|---|---|
| `qa/up.sh --build` | Compila el frontend y levanta todo (sin `--build` reutiliza la última compilación) |
| `backend/.venv/bin/python qa/probes/probe.py` | Reglas de negocio y carga |
| `backend/.venv/bin/python qa/probes/event.py` | Evento de 20 equipos con fallos y podio con el ranking congelado |
| `backend/.venv/bin/python qa/probes/outages.py` | Congela MQTT y Mongo para ver cómo responde |
| `cd qa && npm i && npm run browsers && npm test` | Navegador con Playwright |
| `cd qa && npx playwright test samples` (con `PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers`) | Casos visibles y "Probar código", con capturas en `qa/artifacts/casos/` |
| `cd qa && npx playwright test maze` (con `PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers`) | Generador y mapa del laberinto, con capturas en `qa/artifacts/laberinto/` |
| `cd qa && npx playwright test agent` (con `PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers`) | Una IA se conecta, crea, publica y dirige un torneo; vistas previas en `qa/artifacts/ia/` |
| `cd qa && npm run shots` | Capturas por tema; falla si algún texto no llega a contraste AA, en `qa/artifacts/tema/` |
| `cd qa && npm run views` | Fotos de todas las vistas con datos verosímiles, en `qa/artifacts/$VISTAS_DIR` (por ejemplo, `VISTAS_DIR=vistas/antes`) |
| `cd qa && PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node hojas.mjs antes` | Junta esas fotos en una hoja por grupo |
| `cd qa && PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node maquetas/fotos.mjs` | Fotos de las maquetas de diseño de `qa/maquetas/`, en `qa/artifacts/maquetas/` |
| `cd qa && PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node maquetas/video.mjs` | Video de una partida en la maqueta del mapa de rutas (requiere `ffmpeg`) |
| `qa/video/stack.sh`, luego `cd qa && PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node video/grabar.mjs` | Graba la app real por escenas para el video, con su propia base (unos 15 min) |
| `cd qa/video && npm i && node sonido.mjs && npm run render` | Monta el video en `qa/artifacts/video/codearena.mp4`; textos y encuadres en `src/guion.mjs` |
| `qa/down.sh` | Apaga todo y borra los datos |
| `qa/down.sh --purge` | Además borra navegador, dependencias, logs y capturas |

- **Real:** backend, frontend, MongoDB 7 (en memoria) y broker EMQX.
- **Simulado:** Judge0. `sim/fake_judge.py` ejecuta solo Python y **sin aislamiento**: úsalo solo con código propio.
- El límite de login es de 10 por minuto: espera un minuto entre ejecuciones, o reinicia `qa-api`.
- `--build` deja en `frontend/.next` una compilación que apunta al broker de QA. Recompila antes de usarla para otra cosa.

Puertos (solo 127.0.0.1): 3000 web, 8000 API, 18084 MQTT, 18090 juez, 27018 Mongo.
