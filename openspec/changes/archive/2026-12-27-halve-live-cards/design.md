## Context

Las próximas ya usan una rejilla de dos columnas desde 768 px. Las en vivo usan una sola columna y un laberinto dibujado para una franja ancha.

## Goals / Non-Goals

**Goals:** ver dos competencias en vivo en la misma fila.

**Non-Goals:** cambiar el contenido de la tarjeta, las próximas o las finalizadas.

## Decisions

- **Misma rejilla que las próximas** (`md:grid-cols-2`), para que las columnas queden alineadas entre secciones.
- **Una sola en vivo también ocupa la mitad**: el tamaño no cambia según cuántas haya. La alternativa, estirarla, devuelve el espacio vacío que motivó el cambio.
- **El laberinto usa la mitad de columnas**, para conservar el tamaño de sus pasillos sin recortarlo.

## Risks / Trade-offs

- [Las en vivo ya no se distinguen de las próximas por el ancho] → siguen siendo más altas y son las únicas con franja de color y movimiento.
