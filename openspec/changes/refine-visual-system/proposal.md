# Proposal

## Why

El sistema visual actual gusta y el modo oscuro funciona bien, pero el claro pierde jerarquía: `--muted` es igual a `--background` y los campos son blancos sobre blanco. Además, unos 490 colores fijos en las pantallas esquivan los tokens, así que cada una se ve distinta.

## What Changes

- Se ajustan ocho tokens del modo claro para igualar los niveles de superficie del oscuro.
- Se añaden tokens que faltan: éxito, advertencia, dificultad, colores de equipo y degradado de marca.
- Las pantallas pasan a usar tokens en lugar de colores fijos, una por una.
- Las animaciones quedan reservadas para lo que cambia en vivo.
- Se corrigen detalles puntuales: aviso que tapa "Resolver", espacio vacío en tarjetas y cabecera del ranking.
- El modo oscuro conserva su paleta; solo se corrige el contraste de "Cerrar sesión" y de los botones sobre color.

## Capabilities

### New Capabilities
- `visual-system`: Reglas de color, contraste, movimiento y consistencia entre temas.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `globals.css`, `components/ui/`, `navbar.tsx` y las páginas de inicio, competencia, ranking y administración.
- Sin cambios de backend ni dependencias nuevas.
- El ranking en móvil y público ya está cubierto por `improve-participant-feedback`.
