# Proposal

## Why

Los puntos y envíos viven en el equipo, no en la competencia. Un equipo que ya compitió empieza la siguiente con los puntos anteriores, no puede volver a resolver un problema del banco y puede ganar el laberinto sin resolver nada. Las tres cosas se reprodujeron en `qa/probes/probe.py`.

## What Changes

- Los puntos, envíos y saldo de laberinto pasan a pertenecer a la pareja (competencia, equipo).
- El ranking, la vista privada y el laberinto leen de esa pareja.
- Un script de migración con simulación previa reparte los datos existentes.
- **BREAKING**: `teams.points` y `teams.submissions` dejan de ser la fuente de verdad.

## Capabilities

### New Capabilities
- `competition-scoring`: A qué competencia pertenecen los puntos y envíos de un equipo.

### Modified Capabilities

Ninguna.

## Impact

- Backend: `routes/competition.py`, `routes/ranking.py`, `routes/maze.py`, `routes/users.py`, `services/competition_lifecycle.py`, `services/team_membership.py`, `database.py`.
- Producción: hay que ejecutar la migración y `backend-db-bootstrap.yml` por el índice nuevo.
- Es requisito de `add-dynamic-scoring`.
