# competition-scoring Specification

## Purpose
Define a qué competencia pertenecen los puntos y los envíos de un equipo, y qué se puede hacer con ellos.

## Requirements

### Requirement: Marcador propio por competencia
El sistema SHALL calcular los puntos, problemas resueltos y tiempo de un equipo solo con los envíos hechos en esa competencia.

#### Scenario: Segunda competencia desde cero
- **WHEN** un equipo con 100 puntos en la competencia A se inscribe en la B
- **THEN** el ranking de B lo muestra con 0 puntos y 0 resueltos

#### Scenario: Podio por tiempo
- **WHEN** la competencia B termina sin que nadie llegue a la meta
- **THEN** el podio se ordena solo con los puntos ganados en B

### Requirement: Reutilización de problemas del banco
El sistema SHALL permitir que un equipo resuelva el mismo problema en competencias distintas, y MUST puntuarlo una sola vez en cada una.

#### Scenario: Mismo problema en dos competencias
- **WHEN** un equipo resolvió el problema en A y lo envía correctamente en B
- **THEN** B acepta el envío y suma sus puntos

#### Scenario: Envíos simultáneos
- **WHEN** dos miembros envían a la vez una solución correcta en la misma competencia
- **THEN** los puntos se suman una sola vez

### Requirement: Saldo de laberinto por competencia
El sistema SHALL permitir abrir puertas solo con puntos ganados en la misma competencia.

#### Scenario: Puntos de otra competencia
- **WHEN** un equipo con 100 puntos en A y 0 en B intenta abrir en B una puerta de costo 100
- **THEN** la apertura se rechaza por puntos insuficientes
