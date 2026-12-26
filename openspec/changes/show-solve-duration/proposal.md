# Proposal

## Why

El ranking muestra "último: Suma (en 0:03:58)", pero ese tiempo cuenta desde el acierto anterior del equipo. Se entiende como lo que tardó en resolverlo, que es el dato que interesa. Además, la hora de una competencia se escribe en hora de Bogotá y se muestra en la del navegador.

## What Changes

- Se registra la primera vez que cada participante abre un problema.
- El ranking muestra cuánto tardó quien resolvió el último problema, desde que lo abrió.
- Las horas se muestran e importan siempre en hora de Bogotá.

## Capabilities

### New Capabilities
- `solve-duration`: Medición informativa del tiempo dedicado a un problema.
- `event-time`: Zona horaria única para las competencias.

### Modified Capabilities

Ninguna.

## Impact

- Backend: colección `problem_opens`, `routes/competition.py`, `routes/ranking.py`, `services/participations.py`.
- Frontend: competencia, ranking, inicio y asistente.
- No cambia puntos ni desempates. Los envíos anteriores no tienen esta medición.
