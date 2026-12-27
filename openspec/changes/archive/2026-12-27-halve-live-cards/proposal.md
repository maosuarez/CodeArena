## Why

Las competencias en vivo ocupan todo el ancho del inicio. Con dos o más, la segunda queda fuera de la pantalla y buena parte de cada tarjeta está vacía.

## What Changes

- Las competencias en vivo se muestran de a dos por fila en computador y tableta, cada una a la mitad del ancho.
- En celular siguen ocupando el ancho de la pantalla, una debajo de otra.
- Conservan su altura, su color, su laberinto y su movimiento, que las siguen distinguiendo de las próximas.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `game-look`: las tarjetas en vivo pasan de todo el ancho a la mitad.

## Impact

`frontend/src/app/page.tsx`, `frontend/src/components/home/competition-card.tsx`, `home-skeleton.tsx` y la prueba `qa/e2e/home.spec.ts`. Sin cambios en el backend.
