# maze-generator Specification

## Purpose
Define cómo crea laberintos el administrador sin dibujarlos a mano.

## Requirements

### Requirement: Generación por tamaño y dificultad
El sistema SHALL generar un laberinto completo a partir de un tamaño y una dificultad, y producir otro distinto cada vez que se pida.

#### Scenario: Primer laberinto
- **WHEN** el administrador elige tamaño y dificultad y pulsa generar
- **THEN** obtiene salas con nombre, puertas con precio, inicio y meta, listos para guardar

### Requirement: Meta alcanzable
Todo laberinto generado MUST tener una ruta a la meta que cueste como máximo los puntos garantizados de la competencia.

#### Scenario: Dificultad alta
- **WHEN** se genera un laberinto difícil para una competencia que garantiza 900 puntos
- **THEN** la ruta más barata cuesta como máximo 720

#### Scenario: Competencia sin problemas
- **WHEN** la competencia aún no tiene problemas
- **THEN** se genera con precios de referencia y se avisa que conviene regenerarlo después

### Requirement: Vista previa
El administrador SHALL ver el laberinto completo, el costo de la ruta más barata y los puntos garantizados antes de guardar.

#### Scenario: Descartar
- **WHEN** genera un laberinto y cierra sin guardar
- **THEN** la competencia conserva el anterior

### Requirement: Reemplazo con equipos en juego
Al guardar un laberinto que elimina salas o puertas usadas por un equipo, el sistema MUST devolver a ese equipo al inicio con sus puntos sin gastar, y SHALL pedir confirmación al administrador indicando cuántos equipos se ven afectados.

#### Scenario: Equipo dentro del laberinto anterior
- **WHEN** un equipo abrió puertas y el administrador confirma un laberinto nuevo
- **THEN** el equipo aparece en la entrada nueva con todos sus puntos disponibles

#### Scenario: Cambio que no afecta el avance
- **WHEN** el administrador solo cambia el precio de una puerta
- **THEN** los equipos conservan su posición y sus puertas abiertas

### Requirement: Ajuste manual
El sistema SHALL permitir editar a mano un laberinto generado.

#### Scenario: Cambiar un precio
- **WHEN** el administrador abre la edición manual y cambia el precio de una puerta
- **THEN** la vista previa y el costo de la ruta reflejan el cambio
