# ranking-freeze Specification

## Purpose
Define qué información se oculta en el tramo final de una competencia, quién la sigue viendo y cómo se revela el resultado.

## Requirements

### Requirement: Ranking público congelado
El sistema SHALL mostrar durante el congelamiento el ranking tal como estaba al iniciarlo, con un aviso visible y la hora de inicio.

#### Scenario: Puntos ganados durante el congelamiento
- **WHEN** un equipo con 450 puntos gana 200 durante el congelamiento
- **THEN** el ranking público sigue mostrando 450

### Requirement: Información propia visible
El sistema SHALL mostrar a cada equipo sus puntos, soluciones y saldo reales, y MUST ocultar su posición real.

#### Scenario: Equipo que puntúa
- **WHEN** un miembro de ese equipo abre la competencia
- **THEN** ve 650 puntos y un aviso de que la posición está congelada

### Requirement: Sin filtraciones
El sistema MUST NOT revelar a otros equipos, por ninguna respuesta ni evento en vivo, soluciones, movimientos, llegadas a la meta o cambios en el valor de los problemas ocurridos durante el congelamiento.

#### Scenario: Eventos en vivo
- **WHEN** un equipo resuelve un problema o abre una puerta durante el congelamiento
- **THEN** solo sus miembros reciben el evento

#### Scenario: Laberinto
- **WHEN** un rival consulta el laberinto
- **THEN** ve a los demás equipos donde estaban al iniciar el congelamiento

### Requirement: Podio completo durante el congelamiento
El sistema SHALL mantener activa la competencia hasta su hora final cuando el podio se completa durante el congelamiento, y SHALL guardar las llegadas en secreto y en orden.

#### Scenario: Tercer equipo llega a la meta
- **WHEN** faltan 15 minutos y llega el tercer equipo
- **THEN** la competencia sigue activa y no se anuncia ningún podio

#### Scenario: Aviso al equipo que llega
- **WHEN** un equipo llega a la meta durante el congelamiento
- **THEN** ve que llegó y que su puesto se conocerá en la premiación

#### Scenario: Podio completo antes de congelar
- **WHEN** el podio se completa antes de iniciar el congelamiento
- **THEN** la competencia termina en ese momento y el resultado es público

### Requirement: Revelación del resultado
El sistema SHALL mantener oculto el resultado al terminar hasta que un administrador lo revele.

#### Scenario: Fin de la competencia
- **WHEN** llega la hora final
- **THEN** no se aceptan más envíos y el ranking público sigue congelado

#### Scenario: Premiación
- **WHEN** un administrador revela el resultado
- **THEN** todos ven el ranking y el podio definitivos sin recargar

### Requirement: Vista de administración
El sistema SHALL permitir a los administradores ver el ranking real en cualquier momento.

#### Scenario: Consulta durante el congelamiento
- **WHEN** un administrador abre el ranking desde su panel
- **THEN** puede ver el real, claramente marcado como no público

### Requirement: Configuración del congelamiento
El sistema SHALL congelar 30 minutos por defecto en competencias nuevas y MUST dejar sin congelar las que no lo definan.

#### Scenario: Competencia corta
- **WHEN** el administrador configura un congelamiento igual o mayor que la duración
- **THEN** el sistema lo rechaza

#### Scenario: Competencia anterior a este cambio
- **WHEN** se abre una competencia sin esa configuración
- **THEN** su ranking no se congela
