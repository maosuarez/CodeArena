## MODIFIED Requirements

### Requirement: Tarjetas de competencia
El sistema SHALL distinguir las competencias en vivo, próximas y finalizadas por tamaño, color y movimiento, de más a menos llamativo, y no solo por una etiqueta.

#### Scenario: Varias competencias
- **WHEN** hay varias competencias en vivo
- **THEN** se muestran de a dos por fila, o una por fila en celular, y cada una muestra un laberinto distinto, que no cambia entre visitas

#### Scenario: Competencia próxima
- **WHEN** una competencia aún no empieza
- **THEN** su tarjeta es azul y más baja, y muestra la cuenta regresiva hasta el inicio

#### Scenario: Competencia finalizada
- **WHEN** una competencia terminó
- **THEN** aparece en una lista sin movimiento, con el ganador, los equipos, los participantes y el acceso a los resultados

#### Scenario: Integrantes que cambian después
- **WHEN** alguien deja su equipo tras el cierre
- **THEN** la cantidad de participantes de esa competencia no cambia

#### Scenario: Movimiento reducido
- **WHEN** el sistema operativo pide reducir el movimiento
- **THEN** las tarjetas conservan su dibujo sin moverse

