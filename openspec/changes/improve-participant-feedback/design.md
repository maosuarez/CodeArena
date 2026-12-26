# Design

## Context

FastAPI devuelve `detail` como lista en los 422 y `apiRequest` la pasa a `new Error`. El equipo se lee de `localStorage`, que no se limpia al vencer la sesión.

## Goals / Non-Goals

**Goals:**
- Corregir en los puntos compartidos y no pantalla por pantalla.

**Non-Goals:**
- Rediseño visual.
- Editor de código completo.

## Decisions

### Normalizar errores en `apiRequest`

Convierte cadena o lista en un mensaje; todas las pantallas se benefician.

### El servidor manda en el equipo

`/auth/verify` ya devuelve `teamCode`; se elimina la copia en `localStorage`.

### Borradores en `localStorage`

Suficiente para un solo dispositivo y sin coste de backend. Se borran al ser aceptados o cerrar sesión.

### Logros derivados

Primero en resolver un problema, sin fallos y mayor racha. `sin fallos` requiere `add-dynamic-scoring`; hasta entonces se omite.

## Risks / Trade-offs

- [El borrador queda en un equipo compartido] → la clave incluye el usuario y se limpia al cerrar sesión.
