# Design

## Context

`focusCurrent` calcula el acercamiento para que quepan todas las salas vecinas, con un mínimo de 0,25 (`MIN_ZOOM`). Los textos se dibujan dentro de la escena, a 16 y 17 píxeles, así que se encogen con ella. En una prueba con un laberinto largo a 1366 × 768, 7 de 13 encuadres quedaron por debajo de 0,5.

La barra inferior ya lista las puertas de la sala actual con su precio: alejarse no hace falta para decidir, solo para ubicarse.

## Goals / Non-Goals

**Goals:**
- Que se pueda decidir mirando el mapa, también en portátiles pequeños.

**Non-Goals:**
- Cambiar la separación entre salas; movería los laberintos guardados.
- Limitar el acercamiento manual.

## Decisions

### Mínimo de 0,75 para el encuadre automático
Es el valor con el que un texto de 16 píxeles se ve a 12. El mínimo manual sigue en 0,25. Alternativa: agrandar solo los textos en cualquier encuadre; con todas las vecinas a la vista se encimarían.

### Prioridad al encuadrar
La sala actual siempre se ve. Con el espacio restante se favorecen las puertas que el equipo puede pagar y, entre ellas, las más cercanas. El resto va a los indicadores.

### Indicadores en el borde
Se colocan donde la línea hacia la puerta cruza el área libre, sin quedar bajo los paneles, y se agrupan si coinciden.

### Textos de tamaño fijo en la vista general
Por debajo de 0,75, los textos que se conservan se dibujan compensando la escala. Los nombres de salas visitadas se ocultan, y siguen disponibles al acercarse.

## Risks / Trade-offs

- [Los precios se enciman en laberintos muy densos] → se comprueba con los laberintos largos del generador; si dos chocan, queda delante el que el equipo puede pagar.
- [Se pierde la visión de conjunto al avanzar] → la conservan el minimapa y "Ver todo".
- [`celebrate-goal-arrival` toca el mismo archivo] → se implementa antes; este cambio parte de él.
