# Probar el código con casos de ejemplo

## Why

Hoy la única forma de saber si un programa funciona es enviarlo, y un envío fallido puede restar puntos. Los participantes esperan lo habitual en LeetCode: probar con unos pocos casos sencillos y visibles, y enviar cuando estén listos.

## What Changes

- El administrador marca de uno a tres casos de prueba como visibles. Si no marca ninguno, lo es el primero, que ya se trataba como ejemplo.
- El participante ve esos casos en el editor y puede probar su código con ellos. Por cada caso ve la entrada, la salida esperada y la suya.
- Probar no cuenta como envío: no resta, no puntúa y no queda en el historial de intentos.
- Enviar sigue evaluando todos los casos, primero los visibles. Fallar un caso visible no penaliza.
- "Ganar puntos", en el laberinto, abre la pestaña Problemas con los resueltos ocultos en lugar de una lista aparte.

## Capabilities

### New Capabilities

- `sample-test-runs`: casos visibles y ejecución de prueba sin costo.

### Modified Capabilities

Ninguna archivada. Amplía la regla "fallar el primer caso no penaliza" de `add-dynamic-scoring` a todos los casos visibles.

## Impact

- Backend: `services/judge0.py`, `services/testcases.py`, `routes/competition.py` y el modelo `TestCase`.
- Frontend: editor de la competencia y los formularios de casos del administrador.
- En las competencias existentes, el primer caso de cada problema pasa a ser visible para los equipos inscritos.
- Más ejecuciones en el juez: hasta tres por prueba.
