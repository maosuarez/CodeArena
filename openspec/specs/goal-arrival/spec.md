# goal-arrival Specification

## Purpose
Define qué ve un equipo cuando llega a la meta del laberinto y cómo se conserva ese logro hasta el final de la competencia.

## Requirements

### Requirement: Celebración de la llegada
El sistema SHALL mostrar a cada integrante conectado una celebración con el nombre y avatar del equipo, su puesto y el tiempo de llegada, en cualquier pestaña de la competencia.

#### Scenario: Quien abre la última puerta
- **WHEN** un integrante abre la puerta que lleva a la meta
- **THEN** ve la celebración con el puesto obtenido

#### Scenario: Compañero resolviendo un problema
- **WHEN** el equipo llega mientras otro integrante tiene un problema abierto
- **THEN** ve la celebración y, al cerrarla, conserva el problema y su código

#### Scenario: Recarga posterior
- **WHEN** un integrante que ya la vio recarga la página
- **THEN** la celebración no se repite

### Requirement: Celebración que no bloquea
La celebración SHALL poder cerrarse de inmediato con un botón o con Escape, y MUST NOT cerrarse sola antes de 8 segundos.

#### Scenario: Seguir jugando
- **WHEN** el integrante la cierra
- **THEN** vuelve a donde estaba, con el foco del teclado en su sitio

### Requirement: Logro permanente
El mapa SHALL mostrar en la barra inferior que el equipo llegó y su puesto, y MUST NOT ofrecer puertas en ella, aunque queden puertas cerradas junto a la meta.

#### Scenario: Meta con otra puerta cerrada
- **WHEN** el equipo está en la meta y hay una puerta de 105 puntos sin abrir
- **THEN** la barra muestra el logro y no ofrece esa puerta

#### Scenario: Equipo que vuelve atrás
- **WHEN** el equipo camina a otra sala después de llegar
- **THEN** la barra sigue mostrando el logro

### Requirement: Puesto en secreto
Durante el congelamiento, el sistema SHALL celebrar la llegada sin indicar el puesto y MUST NOT revelar la llegada a otros equipos.

#### Scenario: Llegada con el ranking congelado
- **WHEN** un equipo llega durante el congelamiento
- **THEN** sus integrantes ven la celebración y que el puesto se conocerá en la premiación
- **AND** los rivales no reciben ningún aviso

### Requirement: Una sola ventana a la vez
Si la llegada completa el podio y termina la competencia, el sistema SHALL mostrar solo el podio final.

#### Scenario: Tercer equipo en llegar
- **WHEN** un equipo ocupa el último puesto y la competencia termina
- **THEN** ve el podio final con su equipo destacado, sin otra ventana encima

### Requirement: Movimiento reducido en la celebración
El sistema MUST mostrar la celebración sin partículas ni desplazamientos si el sistema operativo pide reducir el movimiento.

#### Scenario: Preferencia activa
- **WHEN** el equipo llega y el integrante tiene activa esa preferencia
- **THEN** ve el mismo contenido, quieto
