# Design

## Context

Parte de las maquetas de `qa/maquetas/look.html`, aprobadas por el usuario ("como el look de todo lo que tiene que ver con los problemas, con el juego").

## Decisions

- **El motivo son los trazos de laberinto**, dibujados en SVG con los tokens. Aparecen solo donde hay juego: competencia en vivo y acceso al laberinto. En todas las tarjetas perderían su sentido.
- **Las cifras del juego** (reloj, puntos, códigos) van en Geist Mono y a gran tamaño. El resto del texto no cambia.
- **El inicio no tiene sección destacada.** El usuario vio la competencia en vivo como portada, con reloj y marcador, y la descartó por recargada: el protagonismo es de las tarjetas.
- **Una sola pieza destacada en las demás vistas.** Lo demás es más tranquilo, salvo las competencias.
- **Las competencias son tarjetas animadas, no filas.** El usuario vio la lista plana y la descartó: cada competencia debe llamar la atención. El laberinto se genera a partir de su id, así que es siempre el mismo y distinto del resto, sin imágenes que mantener. Se detiene con movimiento reducido.
- **El logo conserva su animación y es el camino al inicio**; no hay botón "Inicio".
- **Solo se mueven las competencias en vivo.** Con la presentación y las próximas también animadas, el inicio mareaba.
- **Las tarjetas de equipo y los emojis de la primera versión se conservan**, a petición del usuario. Sus degradados pasan a tokens (`data-tone`) con contraste suficiente para texto blanco.
- **Se ajustan los tokens, no cada pantalla**, para que ranking y administración hereden el cambio.
- **La sesión tiene tres estados:** verificando, resuelta y sin respuesta. Un error que no sea 401 conserva el token y ofrece reintentar.
- **Se entrega por partes** (sesión e inicio, competencia, resto), con capturas de cada una para opinar.

## Risks

- Cambiar los tokens afecta al contraste: se comprueba en ambos temas con `npm run shots`.
