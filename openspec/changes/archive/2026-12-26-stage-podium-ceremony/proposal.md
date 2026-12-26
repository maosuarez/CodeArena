# Un podio a la altura de la premiación

## Why

El momento más esperado del evento es una ventana pequeña con tres nombres: sin avatares, colores ni puntos, y encima de la tabla que la gente quiere ver. En el proyector no hay suspenso: los tres puestos aparecen a la vez.

## What Changes

- El resultado se presenta a pantalla completa y por partes: tercero, segundo y, al final, el ganador.
- Cada puesto muestra avatar, nombre, color y puntos del equipo, y cómo lo consiguió: "Llegó a la meta" o "Por puntos".
- Al terminar, el podio queda encima de la tabla, sin taparla.
- El mismo podio aparece en el ranking y en la competencia, donde el equipo propio se destaca.
- Quien llega tarde ve el podio completo, sin la presentación, y puede repetirla con "Ver podio".

## Capabilities

### New Capabilities

- `podium-ceremony`: cómo se presenta el resultado final y qué información muestra.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: un componente de podio compartido; `app/ranking/[id]/page.tsx`, `app/competition/[id]/page.tsx`, `lib/types.ts` y `globals.css`.
- Backend: cada puesto del podio que devuelven `/ranking/{id}` y `/competition/private/{id}` añade avatar, color, puntos y forma de llegada. Se calculan al leer, sin migrar datos.
- Sin cambios en quién gana ni en cuándo se revela.
