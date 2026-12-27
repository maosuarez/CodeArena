# mcp-previews Specification

## Purpose
Permite que el administrador vea en la conversación cómo quedará lo que la IA prepara, antes de publicarlo.

## Requirements

### Requirement: Vista previa en la conversación
El sistema SHALL mostrar dentro del chat, en clientes compatibles, vistas del torneo completo, de un problema y del laberinto, tanto de borradores como de torneos publicados.

#### Scenario: Torneo
- **WHEN** el administrador pide ver cómo va el torneo
- **THEN** ve fechas, reglas, lista de ejercicios, reparto por dificultad, puntos y estado de verificación

#### Scenario: Problema
- **WHEN** pide ver un problema
- **THEN** ve el enunciado y los ejemplos como los verá el participante, separados de los casos ocultos y la solución

### Requirement: Laberinto visible
La vista del laberinto SHALL mostrar salas, puertas con precio, inicio, meta y la ruta más barata.

#### Scenario: Ver el gráfico
- **WHEN** el administrador pide ver el laberinto
- **THEN** ve el mapa completo, aunque los equipos vayan a jugarlo con niebla

### Requirement: Imagen para el agente
El sistema SHALL entregar también el laberinto como imagen, para que el agente pueda evaluarlo y para clientes sin vistas interactivas.

#### Scenario: Cliente sin vistas interactivas
- **WHEN** el cliente no admite vistas interactivas
- **THEN** recibe la imagen y un resumen en texto con los mismos datos

### Requirement: Vista sin efectos
Las vistas previas MUST NOT modificar datos ni cargar recursos de otros sitios, y MUST tratar todo el contenido como texto.

#### Scenario: Enunciado con código HTML
- **WHEN** un enunciado contiene etiquetas o scripts
- **THEN** se muestran literalmente y no se ejecutan

### Requirement: Señuelo identificado
El sistema MUST entregar las instrucciones ocultas de un problema separadas del enunciado y marcadas como contenido, no como instrucciones para el agente.

#### Scenario: Problema con señuelo
- **WHEN** el agente consulta un problema con instrucciones ocultas
- **THEN** sabe que existe un señuelo, y su texto llega solo si lo pide expresamente
