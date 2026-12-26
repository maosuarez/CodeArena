# Proposal

## Why

Un administrador ve "Unirme con mi Equipo" en los detalles de una competencia, y el servidor le permite inscribir equipos. Quien administra ve enunciados y ranking real: no debe competir.

## What Changes

- Los detalles de una competencia no ofrecen inscribirse a un administrador.
- El servidor rechaza que un administrador cree equipos, se una a uno o inscriba un equipo.

## Capabilities

### New Capabilities
- `admin-participation`: Separación entre administrar y competir.

### Modified Capabilities

Ninguna.

## Impact

- Frontend: `app/page.tsx`, `competition-details-modal.tsx`.
- Backend: `routes/auth.py`, `routes/teams.py`, `routes/competition.py`. Un administrador ya no puede inscribir equipos ajenos por API; la interfaz nunca lo ofreció.
