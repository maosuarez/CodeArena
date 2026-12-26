# Design

## Context

Los envíos solo se agregan y guardan su tiempo desde el inicio. El progreso del laberinto guarda solo la posición actual, sin historia. El cierre es perezoso: lo dispara una lectura.

## Goals / Non-Goals

**Goals:**
- Que el corte sea reproducible sin depender de una tarea programada.

**Non-Goals:**
- Animación de revelación puesto por puesto.

## Decisions

### Calcular el corte en lugar de copiarlo
El ranking congelado se calcula con los envíos anteriores al corte. Alternativa: guardar una copia al congelar; exige que algo se ejecute justo a esa hora y en serverless no hay garantía.

### Historia de movimientos
`maze_progress` añade `history[]` con nodo, puerta y hora. Permite reconstruir la posición en el corte.

### Un único filtro de visibilidad
Una función decide qué ve cada quien (público, equipo o admin) y la usan todas las lecturas y los eventos. Evita olvidar una vía.

### Eventos privados al canal del equipo
Durante el congelamiento se publican en el canal del equipo y no en el de la competencia. Los navegadores comparten credenciales MQTT y pueden escuchar cualquier canal, así que el contenido se reduce a "hay novedades" y el detalle se pide por la API.

### Llegadas en secreto
El podio se sigue llenando de forma atómica, pero sin cambiar el estado a terminado. Al llegar la hora final se cierra como hoy, conservando los puestos ganados.

## Risks / Trade-offs

- [Un canal MQTT revela actividad aunque no su contenido] → aceptable; la solución completa son credenciales por usuario.
- [El admin olvida revelar] → recordatorio en su panel al terminar.
- [Cambiar la hora final durante el congelamiento mueve el corte] → se advierte al administrador antes de guardar.
