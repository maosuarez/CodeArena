# Proposal

## Why

Hoy resolver primero o décimo vale lo mismo y fallar no cuesta nada, así que conviene probar a ciegas. Se quiere premiar la rapidez y la precisión.

## What Changes

- El valor de un problema baja según cuántos equipos lo resolvieron antes.
- Cada intento fallido propio descuenta una cantidad fija de puntos, igual en todos los problemas, si al final se resuelve.
- No penalizan los errores de compilación, los fallos del juez ni fallar el primer caso de prueba.
- El admin configura los valores por competencia; las existentes conservan el puntaje fijo.
- El participante ve cuánto vale el problema antes de enviar.
- Todos los intentos quedan registrados.

## Capabilities

### New Capabilities
- `dynamic-scoring`: Cálculo del puntaje según orden de resolución e intentos fallidos.

### Modified Capabilities

Ninguna.

## Impact

- Depende de `isolate-competition-scores` y de la distinción de errores del juez de `protect-live-events`.
- Backend: `services/scoring.py` (hoy vacío), envíos, modelos y ranking.
- Frontend: asistente de creación, edición, lista de problemas y editor.
- Los laberintos deben recalcular sus costos: con puntaje variable se reparten menos puntos.
