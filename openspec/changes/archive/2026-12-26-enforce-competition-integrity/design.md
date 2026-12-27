# Design

## Context

Los casos de prueba se guardan por `problemId` global, compartidos entre banco y competencias. El cierre es perezoso: lo dispara cualquier lectura posterior a la hora de fin.

## Goals / Non-Goals

**Goals:**
- Reglas aplicadas en el backend.
- Mantener el cierre perezoso, sin cron.

**Non-Goals:**
- Detección de plagio.
- Supervisión de participantes.

## Decisions

### Copiar los casos a la competencia

Al crear o editar una competencia se copian los casos con clave `(competitionId, problemId)`. Alternativa: impedir el borrado si está en uso; no protege de las ediciones.

### Envíos en curso

Cada evaluación registra su inicio y vence a los 60 s. El cierre espera a que no haya vigentes. Alternativa: rechazar lo que termine tarde; castiga la lentitud del juez.

### Congelar según competencias activas

Se consulta si el equipo está en alguna competencia activa al entrar, salir o crear equipo. No se guarda estado adicional.

## Risks / Trade-offs

- [Un miembro falta el día del evento] → el admin puede modificar la plantilla.
- [Datos existentes inválidos] → solo se valida al escribir.
