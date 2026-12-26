# maze-camera Specification

## Purpose
Define qué parte del laberinto se encuadra en cada momento y el tamaño mínimo al que se leen nombres y precios.

## Requirements

### Requirement: Encuadre legible
Al entrar en una sala, el mapa SHALL centrarla con los nombres y precios a 12 píxeles o más, aunque no quepan todas sus puertas.

#### Scenario: Sala con salidas muy separadas
- **WHEN** el equipo entra en una sala cuyas puertas no caben a ese tamaño
- **THEN** el mapa mantiene el tamaño legible y muestra la sala actual y las puertas más cercanas

#### Scenario: Sala con salidas cercanas
- **WHEN** todas las puertas caben a un tamaño legible
- **THEN** se ven todas sin indicadores en el borde

#### Scenario: Pantalla baja
- **WHEN** el mapa se abre a 1366 × 768 en un laberinto largo
- **THEN** ningún nombre ni precio baja de 12 píxeles al avanzar

### Requirement: Puertas fuera de la vista
El mapa SHALL señalar en el borde cada puerta de la sala actual que no se ve, con su dirección y su precio.

#### Scenario: Puerta más abajo
- **WHEN** una puerta de 80 puntos queda por debajo de la vista
- **THEN** el borde inferior muestra un indicador con "80"

#### Scenario: Usar el indicador
- **WHEN** el participante pulsa el indicador
- **THEN** el mapa se mueve hasta la puerta y la deja elegida, sin gastar puntos

### Requirement: Seguir la elección
El mapa SHALL moverse lo necesario para mostrar la puerta elegida.

#### Scenario: Elegir desde la barra
- **WHEN** el participante elige en la barra una puerta que no se ve
- **THEN** el mapa la muestra junto con su precio

#### Scenario: Puerta ya visible
- **WHEN** la puerta elegida ya se ve completa
- **THEN** el mapa no se mueve

### Requirement: Vista general útil
Al ver todo el laberinto, el mapa SHALL conservar a 12 píxeles o más los precios de las puertas pendientes, la sala actual y la meta, y ocultar los demás nombres si no se leen.

#### Scenario: Laberinto largo completo
- **WHEN** el participante pulsa "Ver todo" con 14 salas visitadas
- **THEN** lee dónde está y cuánto cuesta cada puerta pendiente

#### Scenario: Callejón sin salida
- **WHEN** el equipo llega a una sala sin puertas pendientes
- **THEN** el mapa muestra las puertas pendientes de otras salas con sus precios legibles

### Requirement: Control del participante
El mapa MUST NOT cambiar el encuadre que el participante ajustó a mano hasta que el equipo cambie de sala o elija una puerta.

#### Scenario: Actualización en vivo
- **WHEN** un rival avanza mientras el participante mira otra zona
- **THEN** el mapa no se mueve
