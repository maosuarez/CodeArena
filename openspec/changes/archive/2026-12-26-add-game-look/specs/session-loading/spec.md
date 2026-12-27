# session-loading

## ADDED Requirements

### Requirement: Verificación visible
El sistema SHALL indicar que está recuperando la sesión y MUST NOT mostrar contenido de visitante a quien tiene un token guardado.

#### Scenario: Servidor lento
- **WHEN** alguien con sesión recarga y la verificación tarda
- **THEN** ve un esqueleto de la página, sin "Iniciar sesión"

#### Scenario: Servidor sin respuesta
- **WHEN** la verificación falla por un motivo distinto a una sesión vencida
- **THEN** ve un aviso con la opción de reintentar y su sesión se conserva

#### Scenario: Sesión vencida
- **WHEN** el servidor rechaza el token
- **THEN** ve el inicio de visitante
