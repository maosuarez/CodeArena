# maze-map Specification

## Purpose
Define cómo ve y recorre el laberinto un equipo participante.

## Requirements

### Requirement: Fondo continuo
El mapa SHALL cubrir toda su superficie con el color de las zonas, sin dejar áreas vacías en ninguna posición ni nivel de acercamiento.

#### Scenario: Equipo en una sala del borde superior
- **WHEN** el equipo está en la sala más alta y la cámara la centra
- **THEN** el área por encima mantiene el color de la zona

#### Scenario: Zona sin descubrir
- **WHEN** ninguna sala visible pertenece a la zona siguiente
- **THEN** esa zona no aparece y la última visible se extiende hasta el borde

### Requirement: Pistas limitadas
Con niebla activa, el sistema MUST NOT enviar el nombre de las salas que el equipo no ha visitado.

#### Scenario: Sala vecina
- **WHEN** el equipo ve una puerta hacia una sala que no ha visitado
- **THEN** conoce el precio, pero la sala aparece como desconocida

### Requirement: Ir y abrir
El sistema SHALL permitir elegir cualquier puerta que toque una sala visitada y llevar al equipo hasta ella por puertas ya abiertas antes de abrirla.

#### Scenario: Puerta pendiente en otra sala
- **WHEN** el equipo elige una puerta de una sala anterior y confirma
- **THEN** vuelve sin costo, paga esa puerta y pasa a la sala nueva

#### Scenario: Puntos insuficientes
- **WHEN** el precio supera los puntos disponibles
- **THEN** la puerta no se puede abrir y se indica cuántos puntos faltan

### Requirement: Confirmación del gasto
El sistema MUST pedir una segunda acción antes de gastar puntos.

#### Scenario: Primer clic
- **WHEN** el participante hace clic en una puerta con precio
- **THEN** la puerta queda elegida y se muestra cuántos puntos quedarían, sin gastarlos

### Requirement: Ganar puntos desde el mapa
El mapa SHALL ofrecer los problemas sin resolver y permitir abrirlos sin salir de él.

#### Scenario: Resolver y seguir
- **WHEN** el participante resuelve un problema abierto desde el mapa y cierra el editor
- **THEN** vuelve al mapa con los puntos actualizados
