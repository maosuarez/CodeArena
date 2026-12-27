# mcp-event-control Specification

## Purpose
Define qué puede hacer un agente de IA con torneos ya publicados y cómo se evitan daños durante un evento.

## Requirements

### Requirement: Seguimiento del evento
El sistema SHALL permitir consultar estado, tiempo restante, ranking real, progreso por problema y equipos inscritos.

#### Scenario: Ranking congelado
- **WHEN** el administrador pregunta quién va ganando con el ranking congelado
- **THEN** recibe el ranking real con el aviso de que aún es secreto para los participantes

### Requirement: Operación del evento
El sistema SHALL permitir editar un torneo publicado, extenderlo, cerrarlo, revelar resultados, eliminarlo y gestionar equipos con las mismas reglas y efectos que el panel.

#### Scenario: Extender
- **WHEN** el administrador pide 15 minutos más y confirma
- **THEN** la hora de fin cambia para todos como si se hubiera hecho en el panel

#### Scenario: Revelar antes de tiempo
- **WHEN** se pide revelar resultados de un torneo sin terminar
- **THEN** se rechaza con el mismo motivo que en el panel

### Requirement: Confirmación en dos pasos
El sistema MUST exigir una confirmación previa para publicar, eliminar, cerrar, revelar, mover o eliminar equipos, modificar un torneo activo y cambiar un horario que lo inicie o lo termine en el acto. El primer paso SHALL describir el efecto sin aplicarlo.

#### Scenario: Eliminar un torneo
- **WHEN** el agente pide eliminar un torneo con equipos inscritos
- **THEN** recibe un resumen con los equipos y envíos que se perderían, y nada se elimina hasta confirmar

#### Scenario: Confirmación vencida
- **WHEN** se confirma después de 10 minutos o cuando el objeto ya cambió
- **THEN** se rechaza y se pide un resumen nuevo

#### Scenario: Confirmación ajena
- **WHEN** se usa la confirmación en otra acción, objeto o conexión
- **THEN** se rechaza

### Requirement: Acciones señaladas
El sistema SHALL declarar ante el cliente qué herramientas solo consultan, cuáles modifican y cuáles destruyen, para que este pueda pedir permiso al administrador.

#### Scenario: Herramienta destructiva
- **WHEN** el cliente lista las herramientas
- **THEN** la que aplica eliminaciones figura como destructiva y las consultas como de solo lectura

### Requirement: Datos protegidos
El sistema MUST NOT entregar al agente contraseñas, correos ni códigos de invitación de equipo.

#### Scenario: Listar equipos
- **WHEN** el agente lista los equipos de un torneo
- **THEN** recibe nombre, integrantes e identificador público, sin el código

### Requirement: Eventos en vivo sin interferencia
El sistema SHALL limitar la verificación de soluciones mientras haya un torneo activo, para no retrasar la evaluación de los participantes.

#### Scenario: Preparar otro torneo durante un evento
- **WHEN** se verifica un problema mientras otro torneo está activo
- **THEN** los casos se ejecutan de uno en uno
