# visual-system Specification

## Purpose
Define las reglas de color, contraste y movimiento que mantienen la interfaz legible y consistente en modo claro y oscuro.

## Requirements

### Requirement: Superficies distinguibles
La interfaz SHALL diferenciar visualmente fondo, tarjeta, superficie secundaria y campo de texto en ambos temas.

#### Scenario: Formulario en modo claro
- **WHEN** un administrador abre el asistente de creación en modo claro
- **THEN** cada campo muestra un borde visible sin necesidad de enfocarlo

#### Scenario: Pestañas en modo claro
- **WHEN** un participante abre una competencia en modo claro
- **THEN** la barra de pestañas se distingue del fondo y la pestaña activa se distingue de las demás

### Requirement: Contraste legible
La interfaz SHALL cumplir un contraste mínimo de 4.5:1 en texto normal y 3:1 en texto grande, en ambos temas.

#### Scenario: Etiquetas de dificultad
- **WHEN** se muestran "Fácil", "Medio" y "Difícil" en modo claro
- **THEN** cada etiqueta alcanza al menos 4.5:1

#### Scenario: Botones con degradado
- **WHEN** se muestra "Crear Nuevo Equipo" en modo oscuro
- **THEN** el texto alcanza al menos 4.5:1 en todo el degradado

### Requirement: Colores con significado único
La interfaz SHALL usar el mismo color para el mismo significado en todas las pantallas.

#### Scenario: Dificultad
- **WHEN** un problema difícil aparece en la competencia, el banco y el asistente
- **THEN** su etiqueta tiene el mismo color en las tres pantallas

### Requirement: Movimiento con propósito
La interfaz SHALL animar cambios de estado, información en vivo y las tarjetas de competencias en vivo, y MUST respetar la preferencia de movimiento reducido.

#### Scenario: Inicio en reposo
- **WHEN** un visitante mira la página de inicio sin interactuar
- **THEN** solo se mueven las tarjetas de competencias en vivo

#### Scenario: Movimiento reducido
- **WHEN** el sistema operativo pide reducir el movimiento
- **THEN** no hay animaciones en bucle

### Requirement: Avisos que no estorban
Los avisos persistentes MUST NOT cubrir las acciones principales.

#### Scenario: Sin conexión en vivo
- **WHEN** falla la conexión en vivo durante una competencia
- **THEN** el aviso es visible y todos los botones "Resolver" siguen accesibles
