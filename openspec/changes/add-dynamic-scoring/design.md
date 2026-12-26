# Design

## Context

Fórmula: `puntos = redondeo(max(0.30·base, base·max(0.50, 1 − 0.05·k) − d·f))`, con `k` = equipos que lo resolvieron antes, `f` = fallos propios que penalizan y `d` = 10 % de la base de un problema fácil. El estudio que la respalda está en `docs/estudio-plataformas.md`.

## Goals / Non-Goals

**Goals:**
- Puntaje explicable en una frase.
- Sin transacciones: el Mongo local es standalone.

**Non-Goals:**
- Rating entre competencias.
- Puntaje parcial por casos.

## Decisions

### Decaimiento por orden y no por minuto

Responde a la idea pedida: importa quién resolvió antes. El tiempo sigue desempatando. AtCoder e ICPC usan el tiempo como desempate.

### Descuento fijo por fallo
Como en Codeforces (50 puntos por fallo en cualquier problema). Con bases 100/200/300 un fallo cuesta 10 puntos: 10 % en un fácil y 3,3 % en un difícil, donde fallar es más normal. Alternativas: 10 % de cada base, que castiga con 30 puntos por fallo justo los problemas difíciles; o ese 10 % con tope, que deja de disuadir al llegar a él.

### El primer caso no penaliza
Codeforces no cuenta el fallo en el primer pretest. Suele delatar un error de formato, no de lógica. Convención para el admin: el caso 1 es el ejemplo del enunciado; el asistente debe indicarlo.

### El tiempo excedido sí penaliza
El informe recibido dice que LeetCode no penaliza "Timeout", pero sus reglas cuentan "Time Limit Exceeded". Se interpreta que lo primero es un fallo del sistema.

### El mínimo del 50 % por orden
Con 10 equipos el último recibe el 55 %, así que ese mínimo solo actúa desde el undécimo. Se conserva como protección para eventos grandes.

### No retroactivo

CTFd baja también el puntaje de quien ya resolvió. Aquí no: los puntos se gastan en el laberinto y reducirlos después dejaría saldos negativos.

### Asignación en tres pasos

1) Reservar la solución en la participación, condicionada a que no exista. 2) Añadir el equipo a la lista `solve_order.teams` del problema, sin repetirlo; su índice es `k`. Una lista, y no un contador, permite repetir el paso tras una caída sin perder el puesto. 3) Escribir puntos y sumar. Si el proceso muere entre medias, la siguiente lectura completa la reserva pendiente.

### Colección `attempts`

Guarda competencia, problema, equipo, miembro, código, veredicto y hora de recepción. Sirve para penalizar, resolver reclamos y buscar plagio.

### Fallos contados por hora de recepción

Solo cuentan los recibidos antes que la solución aceptada, aunque el juez termine en otro orden.

## Risks / Trade-offs

- [El orden depende de la latencia del juez] → la diferencia entre posiciones contiguas es solo del 5 %.
- [El valor visible revela cuántos equipos resolvieron] → si más adelante se congela el ranking, debe congelarse también el valor mostrado.
- [Un equipo temeroso no envía] → suelo del 30 %, descuento fijo pequeño y valor visible antes de enviar.
- [Laberintos actuales inalcanzables] → advertencia al guardar.
- [Crece el almacenamiento en M0] → código limitado a 64 KB y limpieza tras el evento.
