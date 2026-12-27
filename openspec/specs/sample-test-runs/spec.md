# sample-test-runs Specification

## Purpose
Dejar que cada equipo pruebe su código con los casos visibles de un problema antes de enviarlo, sin afectar su marcador.

## Requirements

### Requirement: Casos visibles
El sistema SHALL mostrar a los equipos inscritos entre uno y tres casos de prueba por problema, elegidos por el administrador, y MUST NOT revelar los demás.

#### Scenario: Casos marcados
- **WHEN** un problema tiene cinco casos y dos están marcados como visibles
- **THEN** el participante recibe solo esos dos

#### Scenario: Sin casos marcados
- **WHEN** ningún caso está marcado
- **THEN** el visible es el primero

#### Scenario: Antes de empezar o sin inscripción
- **WHEN** la competencia no ha iniciado o el equipo no está inscrito
- **THEN** el sistema no entrega ningún caso

### Requirement: Prueba sin costo
El sistema SHALL ejecutar el código contra los casos visibles y mostrar la entrada, la salida esperada y la obtenida, sin afectar puntos, penalizaciones ni intentos.

#### Scenario: Prueba fallida
- **WHEN** un participante prueba un programa incorrecto
- **THEN** ve en qué caso difiere su salida y el valor del problema no cambia

#### Scenario: Prueba correcta
- **WHEN** el programa pasa todos los casos visibles
- **THEN** el problema sigue sin resolver hasta que lo envíe

### Requirement: Envío contra todos los casos
El sistema SHALL evaluar cada envío contra todos los casos, y MUST NOT penalizar los que fallan un caso visible.

#### Scenario: Falla un caso oculto
- **WHEN** un envío pasa los visibles y falla uno oculto
- **THEN** penaliza según la política y no se muestra la entrada de ese caso

### Requirement: Acceso a los problemas desde el laberinto
El sistema SHALL llevar a la lista de problemas, sin los ya resueltos, al elegir "Ganar puntos".

#### Scenario: Muchos problemas pendientes
- **WHEN** a un equipo le faltan 80 problemas y elige "Ganar puntos"
- **THEN** los ve en la pestaña Problemas, con su buscador y sus filtros
