# Design

## Context

Medido en local con un proceso y 60 equipos: 180 lecturas simultáneas de la vista privada dan p95 de 11 s; el laberinto, 12,5 s; el ranking, que ya agrupa consultas, 3,6 s. Con el broker congelado, un envío pasa de 0,1 a 5,1 s. El límite de slowapi vive en memoria, así que en serverless tampoco es global.

## Goals / Non-Goals

**Goals:**
- Resistir un aula de unas 200 personas.
- No añadir infraestructura nueva.

**Non-Goals:**
- Cola de evaluación persistente.
- Alta disponibilidad del broker.

## Decisions

### Límite por cuenta, no por sala

Login: contador por usuario en Mongo con TTL. Registro: tope alto por IP. Alternativa descartada: confiar en `X-Forwarded-For`; no resuelve el NAT del campus y es falsificable si no se valida el proxy.

### Renovación deslizante

Se emite un token nuevo cuando al actual le queda menos de la mitad. Más simple que refresh tokens y evita tokens de 12 h para todos.

### Publicación con tope corto

La publicación MQTT se limita a 400 ms (`MQTT_PUBLISH_TIMEOUT_MS`): la primera conexión TLS no siempre cabe en 300. En serverless una tarea en segundo plano puede congelarse al responder, por eso no se usa fire-and-forget.

### Sondeo cada 10 s

Complementa a MQTT con una petición al ranking mientras la pestaña esté visible.

### Casos en paralelo

Se evalúan en paralelo con concurrencia limitada y un presupuesto total de 45 s; se informa del primer caso fallido por orden.

### Agrupar lecturas

`$in` en lugar de `find_one` por equipo, como ya hace el ranking.

## Risks / Trade-offs

- [El sondeo añade carga] → solo pestañas visibles y consultas agrupadas.
- [Un tope corto pierde eventos] → el sondeo los recupera.
- [Paralelizar satura Judge0] → concurrencia configurable.
