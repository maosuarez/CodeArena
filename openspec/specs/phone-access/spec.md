# phone-access Specification

## Purpose
Define qué puede hacer un participante desde un celular y cómo se le indica que resuelva los problemas en un computador.

## Requirements

### Requirement: Resolver solo en computador
El sistema SHALL impedir que un participante abra el editor de un problema desde un celular y SHALL explicar cómo continuar en un computador.

#### Scenario: Tocar un problema
- **WHEN** un participante toca un problema desde un celular
- **THEN** ve que debe resolverlo en un computador y puede copiar el enlace de la competencia
- **AND** no empieza a contar el tiempo de resolución de ese problema

#### Scenario: Computador con ventana estrecha
- **WHEN** un participante reduce la ventana del navegador en un computador
- **THEN** puede seguir resolviendo

#### Scenario: Tableta o portátil táctil
- **WHEN** un participante entra desde una tableta o un portátil con pantalla táctil
- **THEN** puede resolver con normalidad

### Requirement: Resto disponible en el celular
El sistema SHALL permitir desde un celular crear equipo o unirse, inscribirse, recorrer el laberinto y ver el ranking y el podio.

#### Scenario: Abrir una puerta
- **WHEN** un integrante abre una puerta del laberinto desde su celular
- **THEN** el equipo avanza igual que desde un computador

### Requirement: Aviso anticipado
El sistema SHALL avisar en el inicio y en la lista de problemas, a quien entra desde un celular, que necesitará un computador para resolver.

#### Scenario: Antes de inscribirse
- **WHEN** un participante con equipo abre el inicio desde un celular y hay una competencia disponible
- **THEN** ve el aviso sin tener que inscribirse primero

#### Scenario: Desde un computador
- **WHEN** abre las mismas páginas desde un computador
- **THEN** no ve ningún aviso

### Requirement: Administración sin límites
El sistema MUST NOT limitar a los administradores, que pueden revisar los problemas desde cualquier dispositivo.

#### Scenario: Administrador en el celular
- **WHEN** un administrador toca un problema desde un celular
- **THEN** lo ve como siempre
