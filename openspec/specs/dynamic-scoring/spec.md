# dynamic-scoring Specification

## Purpose
Calcula cuántos puntos recibe un equipo por un problema, premiando resolverlo antes y con menos intentos fallidos.

## Requirements

### Requirement: Valor según el orden
El sistema SHALL reducir el valor de un problema un 5 % de su base por cada equipo que ya lo resolvió, hasta un mínimo del 50 %, salvo que la competencia configure otros porcentajes.

#### Scenario: Primero en resolver
- **WHEN** un equipo es el primero en resolver un problema de base 300 sin fallos
- **THEN** recibe 300 puntos

#### Scenario: Cuarto en resolver
- **WHEN** tres equipos lo resolvieron antes y no tiene fallos
- **THEN** recibe 255 puntos

### Requirement: Penalización por intento fallido
El sistema SHALL descontar, por cada intento fallido previo del equipo en un problema resuelto, un valor fijo igual al 10 % de la base de un problema fácil, salvo que la competencia configure otro valor.

#### Scenario: Cuarto con dos fallos
- **WHEN** los problemas fáciles valen 100 y un equipo resuelve cuarto un problema de base 300 tras dos fallos
- **THEN** recibe 235 puntos

#### Scenario: Mismo descuento en un problema fácil
- **WHEN** los problemas fáciles valen 100 y un equipo resuelve primero uno de ellos tras dos fallos
- **THEN** recibe 80 puntos

#### Scenario: Límite de tiempo excedido
- **WHEN** una solución excede el tiempo límite del problema en el segundo caso o en uno posterior
- **THEN** cuenta como intento fallido

#### Scenario: Problema no resuelto
- **WHEN** un equipo falla cinco veces y nunca lo resuelve
- **THEN** no pierde puntos

### Requirement: Puntaje mínimo
El sistema SHALL otorgar al menos el 30 % de la base por un problema resuelto.

#### Scenario: Muchos fallos
- **WHEN** los problemas fáciles valen 100 y un equipo resuelve decimoquinto un problema de base 300 tras diez fallos
- **THEN** recibe 90 puntos

### Requirement: Intentos que no penalizan
El sistema MUST NOT penalizar errores de compilación, fallos del juez, envíos que fallan el primer caso de prueba ni envíos posteriores a la solución aceptada.

#### Scenario: Error de compilación
- **WHEN** un envío no compila
- **THEN** no aumenta el contador de intentos fallidos

#### Scenario: Falla el primer caso
- **WHEN** un envío da una respuesta incorrecta en el primer caso de prueba
- **THEN** no aumenta el contador y el equipo ve que ese intento no penaliza

### Requirement: Puntaje inmutable
El sistema SHALL mantener los puntos otorgados aunque otros equipos resuelvan el problema después.

#### Scenario: Resuelve otro equipo
- **WHEN** un segundo equipo resuelve el problema
- **THEN** los puntos del primero no cambian

### Requirement: Orden único
El sistema SHALL asignar una posición distinta a cada equipo que resuelve un problema.

#### Scenario: Aceptados a la vez
- **WHEN** dos equipos obtienen un veredicto correcto simultáneamente
- **THEN** uno recibe la posición 1 y el otro la 2

### Requirement: Valor visible
El sistema SHALL mostrar al equipo el valor actual del problema, sus intentos fallidos y el desglose de los puntos obtenidos.

#### Scenario: Antes de enviar
- **WHEN** los problemas fáciles valen 100 y un equipo con un fallo abre un problema de base 300 que nadie ha resuelto
- **THEN** ve 290 puntos y el motivo de la reducción

### Requirement: Configuración por competencia
El sistema SHALL permitir configurar el descuento por orden, el descuento por fallo y los mínimos por competencia y MUST conservar el puntaje fijo en las que no los definan.

#### Scenario: Competencia anterior
- **WHEN** se consulta una competencia creada antes de este cambio
- **THEN** sus puntos no cambian

#### Scenario: Laberinto inalcanzable
- **WHEN** el admin guarda un laberinto cuya ruta más barata supera los puntos mínimos posibles
- **THEN** recibe una advertencia
