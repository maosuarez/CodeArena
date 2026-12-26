# Design

## Context

Todo problema se abre por una sola función, `openProblem`, que también registra la primera apertura para medir cuánto se tarda en resolver.

## Goals / Non-Goals

**Goals:**
- Que nadie descubra a mitad de la competencia que no puede resolver.

**Non-Goals:**
- Impedir trampas: un cliente propio podría enviar soluciones igual que hoy.

## Decisions

### Reconocer el celular por su pantalla táctil y su tamaño físico
Es un celular si la entrada principal es táctil, sin puntero preciso, y el lado corto de la pantalla mide menos de 600 píxeles. No depende del ancho de la ventana, así que un computador con la ventana estrecha no se confunde. Alternativa: leer el `User-Agent`; cambia con "versión de escritorio" y obliga a mantener una lista.

### Bloquear en el navegador
El servidor solo podría fiarse de lo que el navegador dice de sí mismo. Añadirlo daría una falsa sensación de control.

### Bloquear antes de registrar la apertura
Si se registrara al tocarlo en el celular, el tiempo de resolución saldría más largo de lo real.

### Copiar el enlace
Lo habitual es pasar al computador de al lado: el enlace se puede enviar por cualquier chat. Un código QR no ayuda, porque el paso es del celular al computador.

## Risks / Trade-offs

- [Equipo sin computador] → no puede resolver. Es la decisión tomada; el aviso anticipado permite organizarse antes.
- [Celular con teclado y ratón conectados] → tiene puntero preciso y se trata como computador, que es lo correcto.
