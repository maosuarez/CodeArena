# mcp-skills Specification

## Purpose
Hace que el agente sepa trabajar con CodeArena desde el primer mensaje, sin que el administrador instale ni explique nada.

## Requirements

### Requirement: Skills incluidas en la conexión
El servidor SHALL ofrecer sus skills a los clientes que admiten skills por MCP, sin instalación aparte.

#### Scenario: Cliente compatible
- **WHEN** el administrador conecta CodeArena en un cliente que admite skills por MCP
- **THEN** el agente puede cargar las guías de CodeArena desde esa conexión

### Requirement: Guías sin soporte de skills
El servidor SHALL ofrecer el mismo contenido por un medio disponible en clientes sin soporte de skills, e indicar al agente cuándo consultarlo.

#### Scenario: Cliente sin skills
- **WHEN** el administrador pide crear un torneo en un cliente sin skills por MCP
- **THEN** el agente puede leer la misma guía antes de empezar

### Requirement: Tareas cubiertas
Las guías SHALL cubrir crear un torneo completo, diseñar y ajustar problemas, diseñar laberintos y dirigir un evento.

#### Scenario: Crear un torneo
- **WHEN** el administrador dice "quiero un torneo de grafos para principiantes de dos horas"
- **THEN** la guía lleva al agente a preguntar solo lo que falta, proponer los ejercicios, verificarlos, mostrar vistas previas y pedir confirmación

#### Scenario: Ajustar la dificultad
- **WHEN** pide subir la complejidad
- **THEN** la guía define qué distingue fácil, medio y difícil, y exige actualizar enunciado, casos, límites y solución juntos

### Requirement: Guías vigentes
Las guías MUST nombrar solo herramientas que existen.

#### Scenario: Herramienta renombrada
- **WHEN** se renombra una herramienta y una guía conserva el nombre anterior
- **THEN** la comprobación automática falla antes de desplegar
