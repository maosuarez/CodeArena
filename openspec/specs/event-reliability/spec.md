# event-reliability Specification

## Purpose
Garantiza que un evento en vivo siga siendo jugable con muchos participantes en la misma red y con servicios externos degradados.

## Requirements

### Requirement: Registro desde una red compartida
El sistema SHALL permitir que al menos 200 personas se registren e inicien sesión en 10 minutos desde la misma IP.

#### Scenario: Aula completa
- **WHEN** 200 estudiantes se registran desde la misma red en 10 minutos
- **THEN** ninguno recibe un error por límite de peticiones

#### Scenario: Fuerza bruta
- **WHEN** se hacen 11 intentos fallidos sobre la misma cuenta en un minuto
- **THEN** el intento 11 se rechaza por límite

### Requirement: Sesión que cubre la competencia
El sistema SHALL mantener la sesión de un participante activo durante toda la competencia.

#### Scenario: Competencia de 12 horas
- **WHEN** un participante sigue activo tres horas después de iniciar sesión
- **THEN** puede enviar soluciones sin volver a autenticarse

### Requirement: Eventos en vivo sin bloqueo
El sistema SHALL responder a un envío sin esperar al broker de eventos.

#### Scenario: Broker colgado
- **WHEN** el broker no responde y un equipo envía una solución correcta
- **THEN** la respuesta llega con menos de 500 ms adicionales

### Requirement: Marcador con respaldo
El sistema SHALL actualizar el ranking y la posición propia en 15 segundos como máximo, aunque no haya eventos en vivo.

#### Scenario: Sin broker
- **WHEN** un equipo puntúa con el broker caído
- **THEN** el ranking abierto muestra los puntos en 15 segundos como máximo

#### Scenario: Puntúa un rival
- **WHEN** un rival supera a mi equipo
- **THEN** mi posición se actualiza sin recargar

### Requirement: Fallo del juez diferenciado
El sistema SHALL responder con un error de servicio cuando el juez falla, y MUST NOT registrarlo como solución incorrecta.

#### Scenario: Juez no disponible
- **WHEN** el juez no responde durante una evaluación
- **THEN** el participante ve que puede reintentar y no se cuenta un intento fallido

### Requirement: Evaluación acotada
El sistema SHALL terminar cada evaluación antes del límite de la función que la ejecuta.

#### Scenario: Muchos casos
- **WHEN** un problema con 30 casos se evalúa con un juez lento
- **THEN** la petición responde antes de 50 segundos con un veredicto o un error de servicio

### Requirement: Salud verificable
El sistema SHALL informar de estado no disponible cuando la base de datos no responde.

#### Scenario: Base caída
- **WHEN** la base de datos no responde
- **THEN** `/health` devuelve 503 en 3 segundos como máximo

### Requirement: Lecturas estables
El sistema SHALL usar un número de consultas independiente de la cantidad de equipos al servir la competencia y el laberinto.

#### Scenario: 60 equipos
- **WHEN** se pide la vista privada con 60 equipos inscritos
- **THEN** se hace la misma cantidad de consultas que con 5
