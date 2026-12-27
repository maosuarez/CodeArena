# admin-participation Specification

## Purpose
Mantiene separadas las cuentas que administran de las que compiten.

## Requirements

### Requirement: Administradores fuera de la competencia
El sistema MUST NOT permitir que un administrador cree equipos, se una a uno o inscriba un equipo en una competencia, y MUST NOT ofrecerle esas acciones.

#### Scenario: Detalles de una competencia activa
- **WHEN** un administrador abre "Ver Detalles" de una competencia activa
- **THEN** ve la información sin ninguna opción de inscribirse

#### Scenario: Petición directa
- **WHEN** un administrador pide por la API crear un equipo, unirse a uno o inscribirlo
- **THEN** el sistema lo rechaza y nada cambia

#### Scenario: Participante
- **WHEN** un participante abre los detalles de una competencia en la que no está inscrito
- **THEN** puede inscribir a su equipo
