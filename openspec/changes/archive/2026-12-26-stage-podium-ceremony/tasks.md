# Tasks

## 1. Datos

- [x] 1.1 Añadir avatar, color, puntos y forma de llegada a cada puesto en el ranking y en la vista privada; verificar con tests de meta, puntos, equipo eliminado y competencia anterior
- [x] 1.2 Comprobar que nada de eso sale antes de revelar; verificar ampliando `backend/tests/test_freeze.py`

## 2. Podio

- [x] 2.1 Crear el componente compartido y ponerlo encima de la tabla en el ranking; verificar con capturas en ambos temas, a 390 px y a 1920 × 1080
- [x] 2.2 Usarlo en la competencia, con el equipo propio destacado y su puesto final; verificar con un equipo dentro y otro fuera del podio

## 3. Presentación

- [x] 3.1 Presentar los puestos por partes a pantalla completa; verificar con Playwright el orden y que la tabla definitiva no se ve antes
- [x] 3.2 Añadir omitir, repetir, visita posterior y movimiento reducido; verificar cada caso con Playwright
- [x] 3.3 Mostrar la revelación sin demora en modo presentación; verificar que el proyector no va después que los participantes

## 4. Cierre

- [x] 4.1 Actualizar `docs/context.md` y pasar los tests del backend, `npm run lint`, `npm run build` y la batería de `qa/`
