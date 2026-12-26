# ranking-motion Specification

## Purpose
Define cómo se hacen visibles en el ranking los cambios de puesto y de puntos, también a distancia en un proyector.

## Requirements

### Requirement: Desplazamiento visible
El ranking SHALL mover cada fila desde su puesto anterior hasta el nuevo en menos de un segundo, con la que sube por encima de las demás.

#### Scenario: Equipo que sube
- **WHEN** un equipo pasa del cuarto al segundo puesto
- **THEN** su fila se desliza hacia arriba y las otras dos bajan a la vez

#### Scenario: Cambios seguidos
- **WHEN** llega otro cambio antes de terminar el movimiento
- **THEN** las filas continúan desde donde se ven, sin saltos

### Requirement: Indicador de cambio
El ranking SHALL mostrar durante 8 segundos cuántos puestos subió o bajó cada equipo y cuántos puntos ganó, sin depender solo del color.

#### Scenario: Subida con puntos
- **WHEN** un equipo gana 200 puntos y sube dos puestos
- **THEN** se ven "▲ 2" junto al puesto y "+200" junto al total

#### Scenario: Puntos sin cambio de puesto
- **WHEN** el líder gana 100 puntos y sigue primero
- **THEN** se ve "+100" y ningún indicador de puesto

### Requirement: Solo cambios reales
El ranking MUST NOT animar ni indicar cambios al cargar la página, al alternar entre el ranking público y el real, ni cuando una actualización no altera los datos.

#### Scenario: Ver el ranking real
- **WHEN** un administrador alterna entre el público y el real
- **THEN** la tabla cambia sin indicadores de subida o bajada

#### Scenario: Ranking congelado
- **WHEN** un equipo gana puntos durante el congelamiento
- **THEN** el ranking público no se mueve ni muestra indicadores

### Requirement: Movimiento reducido en el ranking
Si el sistema operativo pide reducir el movimiento, el ranking SHALL cambiar el orden sin desplazamientos y conservar los indicadores.

#### Scenario: Preferencia activa
- **WHEN** un equipo sube de puesto
- **THEN** la fila aparece en su nuevo lugar con "▲ 2"
