# Resolver problemas solo desde un computador

## Why

Desde un celular se puede hacer todo, incluso enviar soluciones, aunque la ventana del problema no cabe y el botón de enviar se sale por el borde. Nadie avisa de que esa parte está pensada para un computador, y quien lo descubre en plena competencia pierde tiempo.

## What Changes

- En un celular no se pueden abrir los problemas: en su lugar se explica que hay que seguir en un computador y se ofrece copiar el enlace.
- La lista de problemas sigue visible, con un aviso arriba y sin botones de resolver.
- Antes de inscribirse desde un celular, el inicio avisa de que para resolver hará falta un computador.
- Todo lo demás funciona igual: crear equipo, inscribirse, laberinto, ranking y podio.

## Capabilities

### New Capabilities

- `phone-access`: qué se puede hacer desde un celular y qué se explica cuando no se puede.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `app/page.tsx`, `app/competition/[id]/page.tsx` y un hook nuevo que reconoce el celular.
- Sin cambios de backend: es una ayuda para el participante, no una medida contra trampas.
- Las tabletas y los portátiles táctiles no cambian.
