# mcp-authoring Specification

## Purpose
Define cómo un agente de IA crea y edita torneos, problemas, respuestas y laberintos en nombre del administrador, sin que nada llegue a los participantes antes de revisarse.

## Requirements

### Requirement: Torneo como borrador
Todo torneo creado por un agente SHALL empezar como borrador editable por partes, y MUST NOT ser visible para participantes ni visitantes hasta publicarse.

#### Scenario: Borrador incompleto
- **WHEN** el agente crea un torneo solo con título y tema
- **THEN** se guarda, y la respuesta indica qué falta para publicarlo

#### Scenario: Visitante
- **WHEN** alguien sin permisos consulta los torneos
- **THEN** no aparece el borrador ni nada de su contenido

#### Scenario: Retomar otro día
- **WHEN** el administrador pide continuar un borrador en otra conversación
- **THEN** el agente lo encuentra con todo lo avanzado

### Requirement: Publicación confirmada
El sistema SHALL publicar un borrador solo si cumple las mismas reglas que el panel y tras una confirmación sobre el contenido exacto que se publicará.

#### Scenario: Publicar
- **WHEN** el administrador confirma un borrador completo
- **THEN** el torneo aparece con sus problemas, casos, puntajes y laberinto, y el borrador deja de estar pendiente

#### Scenario: Cambio posterior al resumen
- **WHEN** el borrador cambia después de mostrar el resumen
- **THEN** la confirmación anterior no sirve y se pide otra

#### Scenario: Confirmación repetida
- **WHEN** se envía dos veces la misma confirmación
- **THEN** existe un solo torneo publicado

### Requirement: Consulta de contenido
El sistema SHALL permitir consultar torneos, borradores y banco, con cantidad de ejercicios, dificultad, puntaje, casos de prueba y soluciones de referencia.

#### Scenario: Resumen de un torneo
- **WHEN** el administrador pregunta cuántos ejercicios hay y qué tan difíciles son
- **THEN** recibe el total, el reparto por dificultad y los puntos en juego

#### Scenario: Ver respuestas
- **WHEN** pide la respuesta de un problema
- **THEN** recibe su solución de referencia y sus casos, o el aviso de que no tiene solución guardada

### Requirement: Edición de problemas
El sistema SHALL permitir agregar, editar, reordenar y quitar problemas uno por uno, propios o del banco, sin alterar los demás.

#### Scenario: Aumentar la complejidad
- **WHEN** el administrador pide hacer más difícil un problema y aprueba la propuesta
- **THEN** cambian su enunciado, casos, límites, dificultad y solución, y los demás problemas quedan igual

#### Scenario: Solución desactualizada
- **WHEN** cambian los casos, los límites o la solución de un problema verificado
- **THEN** el problema vuelve a figurar como no verificado

### Requirement: Solución de referencia privada
El sistema SHALL guardar una solución de referencia por problema y MUST NOT entregarla a participantes o visitantes en ninguna respuesta ni evento.

#### Scenario: Participante inscrito
- **WHEN** un participante abre un torneo cuyos problemas tienen solución guardada
- **THEN** ninguna respuesta incluye la solución ni indica que existe

### Requirement: Verificación con el juez
El sistema SHALL ejecutar la solución de referencia contra todos los casos en el juez real e informar qué casos fallan, con salida esperada y obtenida.

#### Scenario: Caso mal calculado
- **WHEN** un caso tiene una salida esperada distinta a la que produce la solución
- **THEN** se informa el caso y ambas salidas, sin corregir nada por su cuenta

#### Scenario: Juez no disponible
- **WHEN** el juez no responde
- **THEN** el problema queda sin verificar y se informa que no es un error de la solución

### Requirement: Aviso de problemas sin verificar
El sistema SHALL listar los problemas sin verificar en el resumen previo a publicar, y SHALL permitir publicarlos si el administrador lo acepta.

#### Scenario: Publicar sin verificar
- **WHEN** un borrador tiene dos problemas sin verificar
- **THEN** el resumen los nombra antes de pedir la confirmación

### Requirement: Laberinto por conversación
El sistema SHALL generar laberintos por tamaño y dificultad y permitir ajustar salas, puertas y precios, informando la ruta más barata y los puntos garantizados.

#### Scenario: Generar
- **WHEN** el administrador pide un laberinto largo y difícil
- **THEN** obtiene uno con meta alcanzable según las reglas de `maze-generator`

#### Scenario: Puntajes cambiados después
- **WHEN** cambian los problemas o puntajes y la ruta más barata supera los puntos garantizados
- **THEN** el resumen lo advierte

### Requirement: Fechas sin ambigüedad
El sistema SHALL interpretar las fechas sin zona horaria como hora de Bogotá y SHALL devolver siempre la fecha interpretada con su zona.

#### Scenario: Hora local
- **WHEN** el agente envía "2027-03-05 09:00"
- **THEN** el torneo empieza a las 9:00 de Bogotá y la respuesta lo dice

### Requirement: Errores accionables
El sistema SHALL responder a un dato inválido con el campo y el motivo en español, y MUST NOT dejar cambios a medias.

#### Scenario: Puntaje inválido
- **WHEN** el agente envía un puntaje de 0
- **THEN** recibe el campo y la regla incumplida, y el borrador no cambia
