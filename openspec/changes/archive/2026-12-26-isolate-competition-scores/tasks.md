# Tasks

## 1. Modelo y migración

- [x] 1.1 Añadir `participations` y su índice único a `_INDEXES`; verificar con un test que el duplicado falla
- [x] 1.2 Escribir `scripts/migrate_participations.py` con simulación por defecto; verificar con tests de caso claro, ambiguo y reejecución

## 2. Escritura y lectura

- [x] 2.1 Llevar inscripción y envíos a `participations`; verificar que pasa el test de envíos simultáneos
- [x] 2.2 Llevar ranking, vista privada, podio por tiempo y estadísticas de admin; verificar con un test de dos competencias
- [x] 2.3 Llevar el saldo del laberinto; verificar con un test que rechaza puntos ajenos
- [x] 2.4 Limpiar participaciones al disolver un equipo; verificar con un test
- [x] 2.5 Actualizar `docs/context.md` y `CLAUDE.md`; verificar que no describen `teams.points` como total vigente

## 3. Integración

- [x] 3.1 Ejecutar `qa/probes/probe.py`; verificar que las tres sondas de aislamiento dan `ok`
