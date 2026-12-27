# Proposal

## Why

Montar un torneo exige escribir a mano enunciados, casos de prueba, puntajes, fechas y laberinto en varios formularios. El administrador quiere hacerlo conversando: agregar una URL en Claude Desktop, pedir lo que necesita y limitarse a revisar y aprobar.

## What Changes

- CodeArena ofrece un servidor MCP remoto. El administrador agrega su URL como conector en Claude (escritorio, web, celular o Claude Code), inicia sesión con su cuenta de CodeArena y autoriza.
- Desde la conversación puede crear y editar torneos, problemas, casos de prueba, puntajes y laberintos, y consultar cuántos ejercicios hay, de qué dificultad y con qué respuestas.
- Un torneo nuevo nace como **borrador** invisible para los participantes y solo se publica con una confirmación.
- Cada problema puede guardar una **solución de referencia** privada. El sistema la ejecuta en el juez para comprobar que los casos de prueba son correctos.
- Claude muestra **vistas previas** dentro del chat: el torneo, cada problema como lo verá el participante, la distribución de dificultad y el laberinto.
- También puede dirigir el evento: ver el ranking real, extender, cerrar, revelar resultados y gestionar equipos. Lo delicado se confirma antes.
- El propio servidor entrega las **skills**: guías para crear torneos, diseñar problemas, diseñar laberintos y dirigir un evento. No hay que instalar nada aparte.
- El panel muestra las conexiones autorizadas, permite revocarlas y lista lo que se hizo por IA.

El panel actual sigue funcionando igual.

## Capabilities

### New Capabilities
- `mcp-access`: Conexión, autorización, revocación y registro de acciones de los agentes de IA.
- `mcp-authoring`: Creación y edición de torneos, problemas, respuestas y laberintos por conversación, con borradores y verificación.
- `mcp-previews`: Vistas previas visuales dentro de la conversación.
- `mcp-event-control`: Operación de torneos publicados y confirmación de acciones delicadas.
- `mcp-skills`: Guías que el servidor entrega al agente.

### Modified Capabilities

Ninguna. Las reglas de `competition-integrity`, `ranking-freeze`, `maze-generator` y `competition-scoring` se aplican igual a lo que haga la IA.

## Impact

- Backend: módulo nuevo `app/mcp/` montado en la misma aplicación, que reutiliza las rutas de administración existentes; un port a Python del generador de laberintos.
- Frontend: página de autorización y sección de conexiones en el panel.
- Base de datos: colecciones nuevas para borradores, soluciones de referencia, OAuth y registro de acciones. Los índices requieren ejecutar `backend-db-bootstrap.yml`.
- Dependencias: `mcp` (SDK oficial) y `Pillow`; `pydantic` sube de 2.11 a 2.12 o superior porque el SDK lo exige.
- Despliegue: reglas nuevas en `vercel.json` y una variable con la URL pública.
- CodeArena no llama a ningún modelo ni paga tokens: la IA es la del cliente del administrador.

Fuera de alcance: chat de IA dentro de CodeArena, acceso de participantes al MCP, imágenes adjuntas en los enunciados (hoy son solo texto) y publicación en el directorio de conectores.
