# Design

## Context

El servidor entrega todos los enunciados juntos, así que no sabe cuándo se abre cada uno. Hace falta que el navegador avise.

## Decisions

- **Se mide a quien resolvió, no al equipo.** Si alguien abre todos los problemas al empezar para repartirlos, la primera apertura del equipo sería casi siempre el inicio de la competencia.
- **Cuenta la primera apertura.** Cerrar y volver a abrir no reinicia el tiempo.
- **La hora la pone el servidor.** El reloj del navegador puede estar mal.
- **Clave en `_id`** (competencia, usuario y problema): garantiza un solo registro sin un índice nuevo que sincronizar en producción.
- **Se guarda en el envío** (`solveTime`), así respeta el congelamiento como el resto del envío.

## Risks

- El tiempo incluye pausas y trabajo en otros problemas. Por eso es informativo y no afecta puntos ni desempates.
- Si el aviso no llega, no hay medición y el ranking muestra solo el problema.
