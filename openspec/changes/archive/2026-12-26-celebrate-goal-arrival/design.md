# Design

## Context

Hoy la llegada llega por dos vías: el evento `team_finished` (con puesto, solo sin congelar) y la respuesta de `/unlock` (`positionHidden`). Ambas terminan en un aviso breve. El mensaje de `maze-map.tsx` depende de `cards.length === 0`, por eso desaparece si la meta tiene otra puerta.

## Goals / Non-Goals

**Goals:**
- Una sola fuente para saber si el equipo llegó, válida tras recargar.

**Non-Goals:**
- Impedir en el servidor que el equipo siga abriendo puertas.
- Sonido: en un aula con muchos equipos molestaría.

## Decisions

### La llegada se deduce del estado del laberinto
El equipo llegó si `goalNodeId` está entre sus salas visitadas. Funciona con congelamiento, tras recargar y para todos los integrantes. Alternativa: confiar en los eventos; pueden perderse y con el congelamiento no traen la llegada.

### El puesto sale de `podium`
Se busca el `teamId` propio. Si no aparece y el ranking está congelado, se muestra el texto de la premiación.

### Verla una vez por persona
Se recuerda en `localStorage` por usuario y competencia. Quien estaba desconectado la ve al entrar. Alternativa: guardarlo en el servidor; no compensa para un efecto visual.

### Reemplaza al aviso
La celebración sustituye al aviso breve para el equipo propio. Los rivales conservan el suyo ("🥇 Quetzales llegó a la meta").

### Las puertas salen de la barra, no del mapa
Ya no dan ventaja, así que no se promueven. Quien quiera explorar puede elegirlas en el mapa, con la confirmación de siempre.

### Efecto con CSS
Partículas con los colores del equipo y de la marca, animadas en `globals.css`. Sin dependencias nuevas.

## Risks / Trade-offs

- [El estado llega antes que el puesto] → se espera a que cargue la competencia; si tarda más de 2 s, se celebra sin puesto y se completa al llegar.
- [Interrumpe a quien escribe código] → se cierra con Escape y el borrador no se toca.
