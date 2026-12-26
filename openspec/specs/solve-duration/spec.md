# solve-duration Specification

## Purpose
Define cómo se mide y se muestra lo que tarda un participante en resolver un problema.

## Requirements

### Requirement: Tiempo desde la apertura
El sistema SHALL medir el tiempo entre la primera vez que un participante abre un problema y el envío con el que lo resuelve.

#### Scenario: Resuelve lo que abrió
- **WHEN** alguien abre un problema en el minuto 10, lo cierra, lo reabre y lo resuelve en el minuto 14
- **THEN** su tiempo es de 4 minutos

#### Scenario: Compañero que lo abrió antes
- **WHEN** un compañero abrió el problema en el minuto 1 y otra persona lo abre en el 10 y lo resuelve en el 14
- **THEN** el tiempo es de 4 minutos

### Requirement: Tiempo en el ranking
El ranking SHALL mostrar ese tiempo junto al último problema resuelto por cada equipo, y MUST omitirlo si no se midió.

#### Scenario: Envío anterior a este cambio
- **WHEN** el último acierto no tiene medición
- **THEN** se muestra el problema sin ningún tiempo

### Requirement: Dato informativo
El tiempo desde la apertura MUST NOT afectar los puntos ni el orden del ranking.

#### Scenario: Mismo puntaje
- **WHEN** dos equipos empatan en puntos
- **THEN** los ordena la hora de su último acierto, sin importar cuánto tardaron en él
