# Proposal

## Why

El laberinto es la parte menos clara del juego: un grafo pequeño, cuatro tarjetas de explicación y pasos manuales para volver a una puerta pendiente. Para el administrador es peor, porque debe colocar cada nodo, unirlos y ponerles precio uno por uno.

## What Changes

- El laberinto se ve como un mapa de rutas a todo el ancho, con zonas de color que cubren siempre toda la vista.
- Al elegir una puerta lejana, el equipo camina hasta ella y la abre en una sola acción.
- Desde el mapa se puede abrir un problema para ganar puntos.
- El administrador genera el laberinto eligiendo tamaño y dificultad. Los precios se ajustan a los puntos de la competencia.
- El editor manual, la importación y la exportación se conservan como opción avanzada.
- Reemplazar un laberinto en uso ya no deja equipos atrapados: vuelven al inicio con sus puntos.
- Con niebla, el servidor deja de enviar el nombre de las salas sin visitar.

## Capabilities

### New Capabilities
- `maze-map`: Cómo ve y recorre el laberinto un equipo.
- `maze-generator`: Generación automática de laberintos.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `maze-map.tsx` reemplaza a `maze-view.tsx`; cambian `maze-editor.tsx`, la página de la competencia y `globals.css`; se añade `lib/maze-generator.ts`.
- Backend: `routes/maze.py`, los nombres que se envían con niebla y el avance de los equipos al reemplazar un laberinto.
- Los laberintos guardados siguen funcionando. Sin cambios de reglas, puntos, podio, base de datos ni dependencias.
- Fuera de alcance: carga de sesión, aviso en celular y nuevo aspecto del resto de pantallas.
