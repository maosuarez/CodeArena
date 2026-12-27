# Proposal

## Why

Varios errores no se muestran o no se entienden, y es fácil perder el código escrito. En un evento eso se convierte en filas frente a los organizadores.

## What Changes

- Los errores de validación se muestran como texto; hoy aparece `[object Object]`.
- Crear o unirse a un equipo muestra el error; hoy no pasa nada.
- El código se guarda como borrador por problema.
- El equipo mostrado siempre es el del usuario con sesión.
- El ranking se puede proyectar sin iniciar sesión y se adapta al móvil.
- Los logros dejan de ser aleatorios.

## Capabilities

### New Capabilities
- `participant-feedback`: Lo que la interfaz comunica y conserva mientras se participa.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `lib/api.ts`, modales de equipo y login, `useAuth`, `useTeamCode`, páginas de competencia y ranking.
- Backend: logros en `routes/ranking.py`.
