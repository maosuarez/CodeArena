# Proposal

## Why

Varias condiciones normales de un evento en un aula tumban la experiencia: todos comparten IP, la competencia dura más que la sesión y el broker puede fallar.

## What Changes

- Los límites de registro y login dejan de contar a toda la sala como una sola persona.
- La sesión dura al menos lo que dura la competencia.
- Los eventos en vivo dejan de retrasar la respuesta; el marcador se refresca aunque el broker falle.
- Los fallos del juez se distinguen de una respuesta incorrecta y la evaluación tiene un tope de tiempo.
- `/health` comprueba la base de datos.
- Las lecturas dejan de consultar equipo por equipo.
- Se actualiza Next.js y CI ejecuta tests, lint y build.

## Capabilities

### New Capabilities
- `event-reliability`: Comportamiento de la plataforma bajo la carga y los fallos normales de un evento.

### Modified Capabilities

Ninguna.

## Impact

- Backend: `limiter.py`, `auth.py`, `websocket_manager.py`, `judge0.py`, `main.py`, `routes/competition.py`, `routes/maze.py`.
- Frontend: páginas de competencia y ranking, `package.json`.
- CI: nuevo workflow en `.github/workflows/`.
