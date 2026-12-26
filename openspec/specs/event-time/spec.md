# event-time Specification

## Purpose
Mantiene una sola zona horaria para programar y mostrar competencias.

## Requirements

### Requirement: Hora de Bogotá
El sistema SHALL interpretar y mostrar las horas de las competencias en hora de Bogotá, sin depender de la zona del navegador.

#### Scenario: Navegador en otra zona
- **WHEN** una competencia programada a las 10:30 p. m. se ve desde un navegador en UTC
- **THEN** muestra 10:30 p. m.

#### Scenario: Importación desde YAML
- **WHEN** se importa `start_time: "2026-07-01T09:00:00"` desde un navegador en UTC
- **THEN** el asistente muestra el 1 de julio a las 09:00
