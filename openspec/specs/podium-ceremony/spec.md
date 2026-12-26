# podium-ceremony Specification

## Purpose
Define cómo se presenta el resultado final de una competencia al público y a los equipos, y qué datos acompañan a cada puesto.

## Requirements

### Requirement: Presentación por partes
El sistema SHALL presentar el resultado a pantalla completa cuando se conoce mientras la página está abierta, del último puesto del podio al primero, y MUST NOT dejar ver el orden final antes de que aparezca el ganador.

#### Scenario: Premiación en el proyector
- **WHEN** el administrador revela el resultado con el ranking proyectado
- **THEN** aparecen el tercer puesto, el segundo y el primero, en ese orden
- **AND** la tabla definitiva no se ve hasta que aparece el ganador

#### Scenario: Menos de tres equipos en el podio
- **WHEN** solo dos equipos obtuvieron puesto
- **THEN** la presentación tiene dos pasos y no deja un lugar vacío

#### Scenario: Sin ganador
- **WHEN** la competencia termina sin equipos en el podio
- **THEN** no hay presentación y se conserva el aviso actual

### Requirement: Datos de cada puesto
El podio SHALL mostrar de cada equipo su avatar, nombre, color y puntos, y si el puesto se ganó llegando a la meta o por puntos.

#### Scenario: Ganador con menos puntos
- **WHEN** el primer puesto llegó a la meta con 500 puntos y el segundo quedó por puntos con 700
- **THEN** el podio indica "Llegó a la meta" en el primero y "Por puntos" en el segundo

#### Scenario: Equipo eliminado
- **WHEN** un equipo del podio ya no existe
- **THEN** conserva su nombre y su puesto, con un avatar genérico

### Requirement: Podio y tabla a la vez
Al terminar la presentación, el ranking SHALL mostrar el podio encima de la tabla, sin cubrirla.

#### Scenario: Después de la presentación
- **WHEN** termina o se omite
- **THEN** el podio queda arriba y se puede recorrer la tabla completa sin cerrar nada

### Requirement: Control de la presentación
El sistema SHALL permitir omitir la presentación y repetirla.

#### Scenario: Omitir
- **WHEN** alguien pulsa Escape o "Omitir"
- **THEN** se muestra el podio completo

#### Scenario: Visita posterior
- **WHEN** alguien abre una competencia ya finalizada
- **THEN** ve el podio completo sin presentación y puede reproducirla con "Ver podio"

### Requirement: Resultado propio
En la competencia, el podio SHALL destacar al equipo del participante e indicar su puesto final si no está entre los tres primeros.

#### Scenario: Equipo fuera del podio
- **WHEN** un equipo termina quinto y se muestra el resultado
- **THEN** sus integrantes ven el podio y "Su equipo terminó en el puesto 5"

### Requirement: Secreto hasta la revelación
El sistema MUST NOT enviar puntos ni datos de puestos ocultos por el congelamiento antes de que se revele el resultado.

#### Scenario: Competencia terminada sin revelar
- **WHEN** alguien consulta el ranking antes de la premiación
- **THEN** la respuesta no contiene puestos ni puntos posteriores al corte

### Requirement: Movimiento reducido en el podio
Si el sistema operativo pide reducir el movimiento, el podio SHALL conservar el orden por partes sin desplazamientos ni partículas.

#### Scenario: Preferencia activa
- **WHEN** se revela el resultado
- **THEN** los puestos aparecen uno por uno, quietos
