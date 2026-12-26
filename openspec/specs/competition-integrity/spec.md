# competition-integrity Specification

## Purpose
Define quién puede participar, cuándo se cierra una competencia y qué configuraciones son válidas, para que el resultado sea justo.

## Requirements

### Requirement: Plantilla congelada
El sistema SHALL impedir que un usuario entre, salga o cambie de equipo mientras su equipo esté en una competencia activa.

#### Scenario: Cambio a mitad de competencia
- **WHEN** un miembro intenta unirse a otro equipo con la competencia activa
- **THEN** se rechaza con el motivo

#### Scenario: Excepción
- **WHEN** un administrador mueve a un usuario
- **THEN** el cambio se permite

### Requirement: Tamaño de equipo
El sistema SHALL rechazar la inscripción de equipos con más miembros que `maxTeamSize`.

#### Scenario: Equipo grande
- **WHEN** un equipo de 3 se inscribe en una competencia de máximo 1
- **THEN** la inscripción se rechaza

### Requirement: Inscripción cerrada
El sistema SHALL rechazar inscripciones en competencias terminadas o inactivas.

#### Scenario: Competencia terminada
- **WHEN** un equipo intenta inscribirse después del cierre
- **THEN** la inscripción se rechaza y el podio no cambia

### Requirement: Resultado definitivo
El sistema SHALL aceptar los envíos recibidos antes del cierre y MUST publicar el podio solo cuando no queden evaluaciones pendientes.

#### Scenario: Envío en vuelo
- **WHEN** un envío llega 2 segundos antes del cierre y se evalúa después
- **THEN** sus puntos cuentan y el podio se publica con ellos incluidos

### Requirement: Podio con mérito
El sistema SHALL excluir del podio por tiempo a los equipos con 0 puntos.

#### Scenario: Nadie puntuó
- **WHEN** la competencia termina sin puntos
- **THEN** se cierra sin ganador

### Requirement: Reapertura limpia
El sistema SHALL retirar el podio asignado por tiempo cuando un administrador extiende una competencia terminada.

#### Scenario: Extensión
- **WHEN** se amplía una hora una competencia ya cerrada
- **THEN** vuelve a estar activa y sin podio por tiempo

### Requirement: Problemas inmunes al banco
El sistema SHALL conservar enunciado y casos de prueba de una competencia aunque el problema cambie o se borre del banco.

#### Scenario: Borrado en el banco
- **WHEN** se borra del banco un problema de una competencia activa
- **THEN** los equipos pueden seguir resolviéndolo

### Requirement: Configuración válida
El sistema SHALL rechazar problemas sin casos de prueba, puertas con costo negativo, puntajes no positivos, equipos fuera de 1 a 10 miembros y contraseñas de menos de 8 caracteres.

#### Scenario: Problema sin casos
- **WHEN** se publica una competencia con un problema sin casos de prueba
- **THEN** se rechaza indicando el problema

### Requirement: Contenido solo para inscritos
El sistema SHALL entregar enunciados y permitir ánimos solo a miembros de equipos inscritos y a administradores.

#### Scenario: Usuario no inscrito
- **WHEN** un usuario sin inscripción abre una competencia activa
- **THEN** ve los títulos pero no los enunciados
