# Proposal

## Why

Hoy el resultado se conoce antes de la premiación y quien va lejos deja de intentarlo. Además, si tres equipos llegan a la meta del laberinto, la competencia termina de golpe para todos.

## What Changes

- El ranking público se congela los últimos 30 minutos; el admin puede cambiar la duración o desactivarlo.
- Cada equipo sigue viendo sus propios puntos y su saldo, pero no su posición.
- Si el podio del laberinto se completa durante el congelamiento, las llegadas se guardan en secreto y se juega hasta la hora final.
- El admin revela el resultado en la premiación.
- Las competencias existentes no cambian.

## Capabilities

### New Capabilities
- `ranking-freeze`: Qué se oculta al final de una competencia, a quién y cuándo se revela.

### Modified Capabilities

Ninguna.

## Impact

- Depende de `isolate-competition-scores`. Debe coordinarse con `add-dynamic-scoring`, porque el valor visible de un problema delata resoluciones.
- Backend: ranking, vista privada, laberinto, eventos en vivo y cierre de la competencia.
- Frontend: ranking, competencia, laberinto y panel de administración.
