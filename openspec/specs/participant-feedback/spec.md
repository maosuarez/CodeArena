# participant-feedback Specification

## Purpose
Asegura que el participante entienda qué ocurre, no pierda su trabajo y vea siempre información propia y veraz.

## Requirements

### Requirement: Errores comprensibles
El sistema SHALL mostrar en español el motivo de cualquier acción rechazada.

#### Scenario: Contraseña corta
- **WHEN** alguien se registra con una contraseña de 3 caracteres
- **THEN** ve que necesita al menos 8 caracteres

#### Scenario: Código inexistente
- **WHEN** alguien intenta unirse con un código que no existe
- **THEN** ve que el equipo no se encontró y el diálogo sigue abierto

### Requirement: Borrador de código
El sistema SHALL conservar el código escrito por usuario, competencia, problema y lenguaje.

#### Scenario: Cerrar y reabrir
- **WHEN** un participante cierra el problema y lo vuelve a abrir
- **THEN** encuentra su código

#### Scenario: Recarga o sesión vencida
- **WHEN** la página se recarga o la sesión vence
- **THEN** el código sigue disponible al volver

### Requirement: Equipo del usuario actual
El sistema SHALL tomar el equipo de la cuenta con sesión iniciada y MUST NOT mostrar el código de otro usuario.

#### Scenario: Computador compartido
- **WHEN** vence la sesión de un usuario con equipo y entra otro sin equipo
- **THEN** el segundo no ve ningún código de equipo

### Requirement: Ranking público y adaptable
El sistema SHALL mostrar el ranking sin iniciar sesión y sin desborde horizontal en pantallas de 390 px.

#### Scenario: Proyector
- **WHEN** se abre el enlace del ranking sin sesión
- **THEN** se ve el marcador

#### Scenario: Teléfono
- **WHEN** se abre en una pantalla de 390 px
- **THEN** no hay desplazamiento horizontal

### Requirement: Logros verdaderos
El sistema SHALL asignar logros según hechos de la competencia y MUST dar el mismo resultado en cada consulta sin cambios.

#### Scenario: Dos consultas seguidas
- **WHEN** se pide el ranking dos veces sin envíos nuevos
- **THEN** los logros son idénticos
