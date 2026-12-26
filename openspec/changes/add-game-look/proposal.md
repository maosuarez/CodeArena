# Look de juego en toda la aplicación

## Why

El laberinto y los problemas ya se sienten como un juego, pero el inicio sigue siendo una portada genérica: da la bienvenida a quien ya tiene sesión y esconde la competencia en vivo bajo tarjetas iguales. Además, mientras se verifica la sesión, la página parece desconectada.

## What Changes

- **Inicio con sesión:** sin bienvenida. Arriba, la competencia en vivo del equipo, con reloj grande, trazos de laberinto y marcador; luego las dos tarjetas de equipo, con los colores y animaciones de la primera versión; después, las demás competencias.
- **Tarjetas de competencia con vida:** cada una tiene su color, su propio laberinto recorrido por una luz y una cuenta regresiva.
- **Inicio sin sesión:** conserva la presentación, con el mismo aire.
- **Competencia:** problemas separados en "Por resolver" y "Resueltos", y un panel que lleva al laberinto. Se mantienen el buscador y los filtros.
- **Ranking, ventanas y administración:** mismas superficies, cifras y jerarquía.
- **Carga de sesión:** un esqueleto con la forma de la página y "Recuperando tu sesión…". Si el servidor no responde, un aviso para reintentar en lugar de mostrar la vista de visitante.

Los colores siguen siendo los actuales: azul de acento y degradado azul-morado. En oscuro, los grises toman un leve tono azul.

## Capabilities

### New Capabilities

- `game-look`: composición e identidad visual compartida por las vistas.
- `session-loading`: qué se muestra mientras se verifica la sesión.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `globals.css`, `app/page.tsx`, `app/competition/[id]/page.tsx`, `app/ranking/[id]/page.tsx`, `app/admin/*`, `navbar.tsx` y `useAuth.tsx`.
- Sin cambios de backend: el marcador del inicio usa el ranking público, que ya respeta el congelamiento.
- Fuera de alcance: las trabas para competir desde el celular, que tendrán su propio change.
