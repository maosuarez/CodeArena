# Design

## Context

La página reemplaza la lista completa con cada carga (evento en vivo, con un reparto de hasta 2 s, o consulta cada 10 s). Las filas ya tienen una clave estable, `team.id`.

## Goals / Non-Goals

**Goals:**
- Que se entienda quién subió desde el fondo de un salón.

**Non-Goals:**
- Desplazar la página para seguir a un equipo.

## Decisions

### Medir antes y después
Antes de pintar el nuevo orden se comparan las posiciones de cada fila y se anima la diferencia con `transform` y la Web Animations API. Evita recalcular el diseño en cada cuadro. Alternativa: una biblioteca de animación; sería una dependencia para un solo efecto.

### Una sola pieza en movimiento a la vez
La fila ya crece al pasar el cursor con `transform`. El desplazamiento se aplica al `<li>` y el crecimiento queda en la tarjeta, para que no compitan.

### Los cambios se comparan entre cargas de la misma vista
Se guarda el último orden y puntaje mostrado por vista (público o real). La primera carga de cada una solo sirve de referencia.

### Indicadores fuera de la fila de texto
Ocupan un espacio reservado junto al puesto y al total, para que la fila no cambie de tamaño al aparecer.

### Se anuncia el puesto en texto
Cada indicador lleva una etiqueta accesible ("Subió 2 puestos").

## Risks / Trade-offs

- [Muchos equipos cambian a la vez] → solo se animan las filas visibles o que entran a la vista.
- [La pestaña estuvo oculta] → al volver se cambia el orden sin animar movimientos viejos.
- [La premiación revela todo el orden de golpe] → la presentación la decide `stage-podium-ceremony`.
