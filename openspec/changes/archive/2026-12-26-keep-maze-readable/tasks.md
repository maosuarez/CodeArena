# Tasks

## 1. Encuadre

- [x] 1.1 Fijar el mínimo legible y la prioridad de puertas al entrar en una sala; verificar con Playwright que ningún texto baja de 12 píxeles al recorrer un laberinto largo a 1366 × 768 y a 1440 × 900
- [x] 1.2 Mover el mapa hasta la puerta elegida y respetar el ajuste manual; verificar ambos casos con Playwright

## 2. Puertas fuera de la vista

- [x] 2.1 Mostrar indicadores con dirección y precio en el borde; verificar que se pueden usar con ratón y teclado y que no quedan bajo los paneles

## 3. Vista general

- [x] 3.1 Conservar legibles los precios, la sala actual y la meta en "Ver todo", en callejones sin salida y en la vista previa del administrador; verificar con capturas en ambos temas
- [x] 3.2 Comprobar que los precios no se enciman en laberintos largos; verificar en `qa/e2e/moments.spec.ts` con varias semillas

## 4. Cierre

- [x] 4.1 Pasar `npm run lint`, `npm run build` y la batería de `qa/`
