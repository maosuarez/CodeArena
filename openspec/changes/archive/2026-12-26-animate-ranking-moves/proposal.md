# Animar los cambios de puesto

## Why

Cuando un equipo sube, las filas cambian de lugar de golpe. En un proyector, a varios metros, no se alcanza a ver quién subió ni a quién pasó, que es lo más emocionante del ranking en vivo.

## What Changes

- Las filas se deslizan desde su puesto anterior hasta el nuevo.
- El equipo que sube pasa por encima de los demás y queda resaltado unos segundos.
- Junto al puesto aparece cuántos lugares cambió: "▲ 2" o "▼ 1".
- Los puntos nuevos se muestran junto al total: "+200".
- Funciona igual en la vista normal y en el modo presentación, donde es más grande.

## Capabilities

### New Capabilities

- `ranking-motion`: cómo se muestran los cambios de puesto y de puntos en el ranking.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `app/ranking/[id]/page.tsx`, `globals.css` y un hook nuevo para el desplazamiento.
- Sin cambios de backend ni dependencias nuevas.
- Fuera de alcance: el orden, los puntos y los logros.
