# Celebrar la llegada a la meta

## Why

Llegar a la meta es lo que da un puesto en el podio, pero la app lo trata como cualquier aviso: un mensaje de 4 segundos en una esquina de la vista, encima del reloj. Después, la barra del mapa sigue ofreciendo puertas si queda alguna junto a la meta, como si no hubiera pasado nada.

## What Changes

- Al llegar, todo el equipo ve una celebración sobre la pantalla: avatar, "¡Llegaron a la meta!", el puesto y el tiempo.
- La ven también los compañeros que estén en la pestaña de problemas, una sola vez cada uno.
- La barra del mapa deja de ofrecer puertas y muestra el logro y el puesto mientras dure la competencia.
- El mapa marca la meta como conquistada.
- Con el ranking congelado se celebra igual, sin decir el puesto: "Se conocerá en la premiación".

## Capabilities

### New Capabilities

- `goal-arrival`: qué ve un equipo al llegar a la meta y desde entonces.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `maze-map.tsx`, `app/competition/[id]/page.tsx`, `globals.css` y un componente nuevo para la celebración.
- Sin cambios de backend, reglas, puntos ni podio: el puesto ya viaja en `podium` y la llegada en el estado del laberinto.
- Fuera de alcance: la ceremonia final, que va en `stage-podium-ceremony`.
