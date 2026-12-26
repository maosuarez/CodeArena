# Design

## Context

Medido con `npm run shots` en `qa/`, a 1280 px. No mide texto sobre degradados; esos casos se revisaron a la vista.

| | Oscuro | Claro hoy | Claro propuesto |
|---|---|---|---|
| Fondo / tarjeta / secundaria | 0.15 / 0.20 / 0.25 | 0.99 / 1.00 / **0.99** | 0.975 / 1.00 / 0.945 |
| Textos bajo el mínimo en la competencia | 1 | 12 | 4 |

Los 4 restantes son las tres etiquetas de dificultad, que usan colores fijos, y "Cerrar sesión" (4.44).

## Goals / Non-Goals

**Goals:**
- Construir sobre los tokens actuales y conservar la identidad azul-violeta.
- Poder entregar pantalla por pantalla.

**Non-Goals:**
- Rediseñar desde cero, cambiar tipografía o biblioteca de componentes.
- Cambiar la paleta del modo oscuro.

## Decisions

### Empezar por los tokens
Los valores están en `qa/e2e/claro-propuesto.css` y ya se probaron inyectados. Es el cambio más pequeño con más efecto. Alternativa: corregir pantalla por pantalla; repetiría el mismo arreglo y dejaría la causa.

### Neutros con un toque del tono de marca
Los grises claros usan el tono 264 del acento con croma mínima, para que el fondo no compita con las tarjetas blancas.

### Tokens semánticos y de equipo
`success`, `warning`, `difficulty-*`, `team-*` y `brand-gradient`. Sustituyen las clases fijas y las funciones de color duplicadas en cada página.

### Migrar por uso
Orden: competencia, ranking, inicio, administración. Primero lo que se ve durante un evento.

### Evitar regresiones
Una regla de lint rechaza colores fijos en los archivos ya migrados.

## Risks / Trade-offs

- [El acento claro más oscuro cambia la marca] → solo baja la luminosidad de 0.60 a 0.52; se revisa con capturas.
- [Romper el modo oscuro al migrar] → comparar capturas de ambos temas en cada pantalla.
