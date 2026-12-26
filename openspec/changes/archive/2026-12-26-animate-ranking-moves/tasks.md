# Tasks

## 1. Movimiento

- [x] 1.1 Crear el hook que desliza las filas al cambiar el orden; verificar con Playwright que una fila pasa por posiciones intermedias y termina en su puesto
- [x] 1.2 Cubrir cambios seguidos, pestaña oculta y movimiento reducido; verificar cada caso con Playwright

## 2. Indicadores

- [x] 2.1 Mostrar puestos y puntos ganados durante 8 segundos; verificar subida, bajada y puntos sin cambio de puesto
- [x] 2.2 Excluir la primera carga, el cambio entre público y real, y el ranking congelado; verificar que no aparece ningún indicador

## 3. Proyector

- [x] 3.1 Ajustar tamaños en modo presentación; verificar con capturas a 1920 × 1080 en ambos temas y con 40 equipos, animando solo las filas visibles
- [ ] 3.3 Comprobar en un equipo con proyector real que 40 equipos se mueven sin tirones (en QA, sin aceleración gráfica, van a 20–30 cuadros por segundo)
- [x] 3.2 Pasar `npm run lint`, `npm run build` y la batería de `qa/`
