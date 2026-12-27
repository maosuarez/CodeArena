# Mapa legible al avanzar

## Why

Al entrar en una sala, el mapa se aleja hasta que caben todas sus puertas. En un laberinto largo, a 1366 × 768, llegó a mostrarse al 25 % en salas con varias salidas: los nombres y precios quedan en unos 4 píxeles, justo cuando hay más que decidir.

## What Changes

- El mapa ya no se aleja tanto por su cuenta: los nombres y precios se ven siempre a 12 píxeles o más.
- Si una puerta de la sala actual queda fuera de la vista, un indicador en el borde muestra su dirección y su precio.
- Al elegir una puerta, desde la barra o el indicador, el mapa se mueve hasta mostrarla.
- "Ver todo" sigue mostrando el laberinto completo, pero conserva legibles los precios, la sala actual y la meta, y oculta los demás nombres.

## Capabilities

### New Capabilities

- `maze-camera`: qué encuadra el mapa del laberinto y con qué tamaño mínimo se lee.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `maze-map.tsx`, que también usa la vista previa del administrador.
- Sin cambios de backend, del generador ni de los laberintos guardados.
- Fuera de alcance: rediseñar la barra inferior o el minimapa.
