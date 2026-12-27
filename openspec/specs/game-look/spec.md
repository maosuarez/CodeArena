# game-look Specification

## Purpose
Dar a todas las vistas una misma identidad de juego y poner por delante lo que cada persona necesita: su equipo, sus competencias y lo que le falta por resolver.

## Requirements

### Requirement: Inicio con sesión
El sistema SHALL mostrar a quien tiene sesión su equipo y luego las competencias, sin una sección destacada encima, y MUST NOT darle la bienvenida.

#### Scenario: Equipo con competencia en vivo
- **WHEN** un participante inscrito en una competencia activa abre el inicio
- **THEN** la ve primera entre las competencias en vivo, con el tiempo restante y un botón para entrar

#### Scenario: Sin competencia en vivo
- **WHEN** no hay ninguna competencia activa
- **THEN** ve su equipo y las próximas competencias, sin un espacio vacío

#### Scenario: Sin equipo
- **WHEN** un participante no tiene equipo
- **THEN** ve cómo crear uno o unirse con un código antes que las competencias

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

### Requirement: Inicio sin sesión
El sistema SHALL presentar la plataforma e invitar a iniciar sesión a los visitantes.

#### Scenario: Visitante
- **WHEN** alguien sin sesión abre el inicio
- **THEN** ve la presentación, sobre un laberinto quieto, y las competencias

### Requirement: Problemas por estado
El sistema SHALL separar los problemas por resolver de los resueltos y conservar la búsqueda y los filtros.

#### Scenario: Problema resuelto
- **WHEN** el equipo resuelve un problema
- **THEN** pasa a "Resueltos" con los puntos obtenidos

### Requirement: Contraste
El sistema SHALL mantener un contraste mínimo de 4,5:1 en textos, en tema claro y oscuro.

#### Scenario: Comprobación automática
- **WHEN** se ejecutan las capturas por tema
- **THEN** ningún texto queda por debajo del mínimo
