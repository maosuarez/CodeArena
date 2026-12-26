# Design

## Context

La propuesta se eligió con maquetas jugables (`qa/maquetas/rutas.html`). El formato actual, nodos con `x`/`y` de 0 a 100 y puertas con costo, alcanza para representarla.

## Goals / Non-Goals

**Goals:**
- Que se entienda dónde está el equipo y qué puede abrir, también con unas 40 salas.
- Crear un laberinto válido en segundos.

**Non-Goals:**
- Cambiar reglas, puntos o podio.
- Quitar la edición manual.

## Decisions

### Generar por columnas
Cada sala se une solo con la columna siguiente y sin cruzar caminos. Quitar una puerta solo si su destino conserva otra entrada garantiza que toda sala, incluida la meta, sea alcanzable. Alternativa: grafo aleatorio y reacomodo por fuerzas; se enreda al crecer.

### Generar en el navegador
Es una función pura y el administrador ve el resultado al instante. El servidor sigue comprobando la ruta al guardar.

### Precios a partir de los puntos garantizados
La ruta más barata cuesta una parte de lo que gana seguro quien resuelva todo: 40 % fácil, 60 % media y 80 % difícil. Así el laberinto no puede salir imposible.

### Escala fija por laberinto
La separación en pantalla se deduce de las puertas del inicio, que siempre son visibles. Si dependiera de todas las salas visibles, el mapa saltaría con cada descubrimiento.

### Fondo sin bordes
La primera y la última zona visibles se extienden sin límite. La siguiente zona solo aparece cuando se ve una sala suya, para no adelantar cuánto falta.

### Caminar con las llamadas actuales
"Ir y abrir" encadena `/move` y termina en `/unlock`. Si algo falla a mitad de camino, el equipo queda en una sala válida.

## Risks / Trade-offs

- [Un compañero mueve al equipo a la vez] → el servidor rechaza el paso, se avisa y se recarga la posición.
- [Laberintos antiguos dibujados en un lienzo cuadrado] → se ven más anchos, pero conservan orden y conexiones.
- [La posición `x` sugiere el avance] → ya ocurría; las zonas de color lo hacen visible a propósito.
