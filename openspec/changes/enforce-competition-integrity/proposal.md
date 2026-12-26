# Proposal

## Why

Hoy se puede cambiar de equipo a mitad de competencia, inscribirse cuando ya terminó o ganar con 0 puntos, y una acción del admin puede romper una competencia en curso.

## What Changes

- La plantilla del equipo se congela mientras compite; se respeta `maxTeamSize`.
- La inscripción se cierra al terminar la competencia.
- El resultado es definitivo al cerrar: cuentan los envíos recibidos a tiempo y nadie gana con 0 puntos.
- Borrar o editar un problema del banco no afecta a competencias existentes.
- Se validan límites de equipos, puertas, puntajes, casos de prueba y contraseñas.
- Solo los inscritos ven los enunciados y envían ánimos.
- **BREAKING**: `/competition/private/{id}` deja de dar enunciados a quien no está inscrito.

## Capabilities

### New Capabilities
- `competition-integrity`: Reglas de participación, cierre y validez de una competencia.

### Modified Capabilities

Ninguna.

## Impact

- Backend: `routes/teams.py`, `routes/competition.py`, `routes/problems.py`, `routes/users.py`, `models_entity/`, `competition_lifecycle.py`.
- Frontend: inicio y vista de competencia para no inscritos.
