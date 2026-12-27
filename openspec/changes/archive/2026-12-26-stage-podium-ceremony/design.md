# Design

## Context

Hay dos ventanas de podio casi iguales, una en el ranking y otra en la competencia. Los puestos guardan `teamCode`, `teamName` y `finished_at`. El ranking identifica a los equipos por su `_id`, no por `teamId`, así que el navegador no puede cruzar podio y tabla.

El podio se llena primero con quienes llegaron a la meta y luego por puntos. Por eso el ganador puede tener menos puntos que el segundo: sin explicarlo, mostrar los puntos parecería un error.

## Goals / Non-Goals

**Goals:**
- Un solo componente para ambas páginas.
- Que un salón entero entienda quién ganó y por qué.

**Non-Goals:**
- Cambiar cómo se asigna el podio.
- Que el administrador controle cada paso desde su panel.

## Decisions

### El servidor completa cada puesto al leer
Añade `avatar`, `color`, `points` y `byMaze`. Funciona también con competencias pasadas. Se hace después de ocultar lo congelado, para que no haya forma de filtrarlo. Alternativa: guardarlos al cerrar; dejaría sin datos las competencias anteriores.

### Cómo se sabe la forma de llegada
`finished_at` igual a `completed_at` significa puesto por puntos; es la misma regla que ya usa `reopened_fields`.

### Pantalla completa y luego sección
La presentación cubre la página para no adelantar el resultado con la tabla. Al terminar se convierte en una sección encima de ella. Alternativa: conservar una ventana más grande; seguiría tapando la tabla.

### Tiempos
Unos 2 segundos por puesto y una pausa mayor antes del ganador; en total, menos de 9 segundos. No espera ninguna acción, porque quien proyecta puede estar lejos del equipo.

### Cuándo se presenta
Solo si la página estaba abierta sin ganador y luego lo recibe. En cualquier otra carga se muestra el podio completo.

### Sin animar la tabla al revelar
La tabla aparece ya ordenada tras el podio: dos animaciones a la vez se restarían atención.

## Risks / Trade-offs

- [Cada pantalla recibe el aviso con hasta 2 s de diferencia] → un celular puede adelantarse al proyector; la revelación no se reparte en el tiempo cuando el ranking está en modo presentación.
- [El administrador ya vio el ranking real] → la presentación se activa con el resultado público, no con la vista real.
- [Nombres largos] → hasta 30 caracteres, en dos líneas como máximo.
