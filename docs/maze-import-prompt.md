# Importar un laberinto generado con IA

Lo normal es usar **Generar laberinto** en el dashboard de admin. Como alternativa,
**Ajustar a mano** tiene un botón **Importar** que acepta un JSON. Sirve para bocetar un laberinto con una
herramienta de IA y luego afinarlo a mano antes de guardarlo.

## Formato aceptado

Formato "amigable" (recomendado para IA), los nodos se referencian por `label`:

```json
{
  "nodes": [
    { "label": "A", "x": 10, "y": 50 },
    { "label": "B", "x": 90, "y": 50 }
  ],
  "doors": [
    { "from": "A", "to": "B", "cost": 15, "label": "" }
  ],
  "start": "A",
  "goal": "B",
  "fogOfWar": true
}
```

Reglas de validación:

- `x` / `y` van de 0 a 100 (posición en el lienzo); se recortan a `[4, 96]`.
- Cada `label` es único y corto (1-4 caracteres).
- `from` / `to` referencian labels existentes. No se admiten puertas duplicadas
  (tampoco en sentido inverso) ni puertas de un nodo consigo mismo.
- `cost` es un entero `>= 1`. Si falta o es inválido se usa `10`.
- `start` y `goal` deben existir y ser distintos.

También se acepta el formato nativo que exporta el botón **Exportar**
(`nodes` con `id`/`x`/`y`, `doors` con `from_node`/`to_node`, `startNodeId`,
`goalNodeId`).

## Prompt de ejemplo para IA

> Genera un laberinto tipo "frog war" (grafo de nodos conectados por puertas con
> un costo en puntos) y devuélvelo SOLO como JSON válido, sin texto adicional ni
> bloques de código, con este formato exacto:
>
> ```json
> {
>   "nodes": [ { "label": "A", "x": 10, "y": 50 } ],
>   "doors": [ { "from": "A", "to": "B", "cost": 15, "label": "" } ],
>   "start": "A",
>   "goal": "Z",
>   "fogOfWar": true
> }
> ```
>
> Reglas:
> - `x` e `y` van de 0 a 100 (posición en el lienzo). Reparte los nodos para que
>   no se solapen.
> - Cada `label` es único y corto (1-4 caracteres).
> - `from`/`to` referencian labels existentes. No repitas la misma puerta
>   (tampoco en sentido inverso).
> - `cost` es un entero `>= 1` (puntos que cuesta abrir esa puerta).
> - `start` y `goal` son labels existentes y distintos, con al menos un camino
>   entre ellos.
>
> Parámetros de este laberinto:
> - Cantidad de nodos: `<N>`
> - Suma total del costo de TODAS las puertas: `<= <PUNTOS_TOTALES>` (puntos
>   obtenibles resolviendo todos los retos de la competencia; en el peor caso un
>   equipo abre todas las puertas)
> - Complejidad deseada: `<baja | media | alta>` (baja = casi lineal, pocas
>   bifurcaciones; alta = varios ciclos, caminos alternativos y callejones sin
>   salida)
> - Longitud aproximada del camino óptimo (nodos): `<opcional>`
> - Callejones sin salida: `<cantidad aproximada>`

El mismo prompt está disponible con el botón **Copiar prompt para IA** dentro del
panel de importación.
