# Design

## Context

`teams.points` y `teams.submissions[]` son globales; los envíos no guardan la competencia. El update atómico que evita puntuar dos veces debe conservarse.

## Goals / Non-Goals

**Goals:**
- Conservar la atomicidad de un solo documento.
- No depender de transacciones: el Mongo local es standalone.

**Non-Goals:**
- Cambiar la fórmula de puntos.
- Dividir equipos por competencia: el equipo sigue siendo reutilizable.

## Decisions

### Colección `participations`

Un documento por `(competitionId, teamCode)` con índice único, `points` y `submissions[]`. El update condicional actual (`submissions.problem: {$ne}`) se traslada tal cual. Alternativas: guardar un mapa por competencia dentro de `teams` (documento que crece sin límite y rutas dinámicas) o una colección de envíos sueltos (obliga a agregar en cada lectura).

### Se crea al inscribirse

`POST /competition/join` crea la participación. Las lecturas tratan su ausencia como 0 puntos.

### Migración por pertenencia

Cada envío antiguo se asigna a la competencia que contiene ese problema y en la que el equipo está inscrito. Si hay más de una candidata, se lista para decisión manual y no se escribe.

## Risks / Trade-offs

- [Envíos antiguos ambiguos] → la simulación los lista antes de tocar nada.
- [Desplegar durante un evento] → desplegar solo sin competencias activas.

## Migration Plan

1. Respaldar `teams`, `competition` y `maze_progress`.
2. Ejecutar la migración en modo simulación y revisar los ambiguos.
3. Crear el índice, migrar y desplegar.
4. Volver atrás: `teams.points` y `teams.submissions` no se borran en este cambio.
