# Design

## Context

- Las funciones de `routes/competition.py`, `maze.py`, `problems.py`, `ranking.py`, `users.py` y `teams.py` ya contienen las reglas de administración. `require_admin` solo se aplica como dependencia de FastAPI.
- El backend corre en Vercel como función de 60 s y no garantiza eventos `lifespan`; no hay memoria compartida entre instancias.
- `/competition/private/{id}` entrega el objeto `problems` completo a los inscritos: cualquier campo nuevo en un problema se filtraría.
- `inactive` no sirve como borrador: esos torneos aparecen en el inicio.
- `hidden_instructions` es un señuelo con órdenes para asistentes de IA; Claude lo leería al administrar.
- El generador de laberintos vive en `frontend/src/lib/maze-generator.ts` y las pruebas de `qa/` lo importan.

Datos comprobados en la documentación de Claude y en el paquete `mcp` 2.4.1 (diciembre de 2026):

| Tema | Hecho |
| - | - |
| Autenticación | OAuth 2.0 con registro dinámico (DCR) o CIMD, PKCE S256; retorno a `https://claude.ai/api/mcp/auth_callback` o loopback con puerto variable |
| Skills por MCP | En beta; revisión `2026-07-28` sobre Streamable HTTP. Tras activarla, pueden tardar un día en aparecer |
| Límites | 240 s y unos 150.000 caracteres por llamada en Claude; 25.000 tokens en Claude Code |
| SDK de Python | Incluye servidor OAuth con DCR, MCP Apps y un ayudante de skills provisional. No se halló soporte de CIMD. Exige Python 3.11 y `pydantic` ≥ 2.12; el resto de versiones fijadas se resuelve sin conflicto |

## Goals / Non-Goals

**Goals:**
- Una sola implementación de las reglas: el MCP llama al mismo código que el panel.
- Funcionar sin estado entre peticiones.
- Que un error de la IA sea visible y reversible antes de llegar a los participantes.

**Non-Goals:**
- Permisos por alcance (solo lectura, por torneo). Toda conexión tiene los permisos del administrador.
- Edición simultánea con fusión de cambios.

## Decisions

### MCP dentro del backend actual
Módulo `app/mcp/` montado en `/mcp` con Streamable HTTP sin estado y respuestas JSON. URL pública: `https://<dominio>/api/backend/mcp`. Un servicio aparte duplicaría reglas, secretos y despliegue; un MCP local obligaría a instalar algo en cada equipo.

Cada petición crea y cierra su propio gestor de sesiones del SDK, así que no depende del `lifespan` ni guarda nada en memoria.

Comprobado el 2026-12-26 con una réplica mínima (`qa/probes/mcp-vercel/`) en un despliegue temporal de Vercel, con el cliente oficial y con Claude Code:

| Prueba | Resultado |
| - | - |
| Herramientas, imagen, vista interactiva entregada y archivo de skill | Funcionan con los protocolos 2026-07-28 y 2025-11-25 |
| Llamada normal | 0,1 a 0,2 s |
| 20 llamadas simultáneas | Todas correctas, 0,5 a 2,8 s |
| Llamada de 50 s | Completa |
| `401` con `WWW-Authenticate` y cabecera `Authorization` | Llegan intactos |
| `/.well-known/` de la raíz hacia el backend | Funciona con regla en `rewrites` **y** ruta en el servicio; solo con la primera da 502 |

La réplica no incluye Mongo ni OAuth completo, y no se probó en Claude Desktop.

Alternativa si algo de lo pendiente fallara: un MCP local por stdio, instalado como plugin en Claude Code y como extensión en Claude Desktop, que llame a la API actual. Es gratuito, pero hay que instalarlo en cada equipo y no sirve en la web ni en el celular. Una CLI que abra un servidor HTTP local no aporta nada frente a stdio.

### Herramientas que llaman a las rutas existentes
Cada herramienta valida con los modelos Pydantic actuales y llama a la función de la ruta pasando el administrador autenticado. `HTTPException` se traduce a error de herramienta con su texto en español. Llamar por HTTP a la propia API gastaría otra función y otra credencial.

Los problemas de un torneo publicado se cambian con actualizaciones atómicas por `problems.id`, no reescribiendo la lista, para no pisar lo que se edite a la vez en el panel.

### Pocas herramientas, por intención

| Grupo | Herramientas |
| - | - |
| Consulta | `list_tournaments`, `get_tournament`, `list_problems`, `get_problem`, `get_ranking`, `list_teams`, `recent_activity` |
| Creación | `save_draft`, `save_problem`, `remove_problem`, `reorder_problems`, `verify_problem`, `generate_maze`, `save_maze` |
| Vistas | `preview_tournament`, `preview_problem`, `preview_maze` |
| Publicado | `update_tournament`, `prepare_action`, `confirm_action` |
| Guías | `read_guide` |

`save_problem` y las de laberinto aceptan borrador o torneo publicado; `save_problem` también el banco. Sobre un torneo activo devuelven un resumen pendiente de confirmar en lugar de aplicar. `prepare_action` cubre publicar, eliminar (también borradores), cerrar, extender, revelar, mover usuario y eliminar equipo. Una herramienta por endpoint serían más de 30 y el agente elegiría peor.

### Borradores en su propia colección
`competition_drafts` guarda torneo, problemas, casos, soluciones y laberinto, con un número de versión. Publicar llama a `create_competition` y a la función del laberinto. Al estar fuera de `competition`, ninguna ruta pública puede mostrarlos. Un estado `draft` obligaría a revisar cada lectura existente.

El id del torneo se reserva en el borrador, y el borrador se marca «publicando» con una actualización atómica. Así, repetir la confirmación o reintentar tras un fallo no crea un segundo torneo. `create_competition` necesita aceptar ese id sin exponerlo en la API pública.

### Soluciones fuera del problema
`reference_solutions` se indexa por torneo (vacío para el banco) y problema, con código, lenguaje y una huella de lo verificado: solución, casos y límites. «Verificado» se calcula comparando la huella, así que también caduca si alguien cambia los casos en el panel. Se borra junto con el torneo o el problema del banco.

### Verificación
Se reutiliza `judge0.py` con concurrencia configurable por llamada: 1 si hay un torneo activo. `run_samples` recorta la salida a 2.000 caracteres; la verificación compara con el veredicto del juez, no con el texto recortado, e indica cuándo la salida mostrada está incompleta. El presupuesto actual de 45 s puede no bastar con casos en serie: se verifica por tandas y la respuesta dice cuáles faltan.

Una solución y unos casos escritos por la misma IA pueden compartir el mismo error. La skill pide calcular a mano al menos un ejemplo y, cuando sea viable, contrastar con una solución de fuerza bruta.

### OAuth propio con el SDK
CodeArena actúa como servidor de autorización con las rutas del SDK. `/authorize` guarda la solicitud y redirige a `/admin/connect`, una página que reutiliza el inicio de sesión actual y aprueba mediante un endpoint con `require_admin`.

- Tokens opacos y aleatorios; en Mongo solo su SHA-256. Acceso de 1 hora, renovación de 30 días con rotación, códigos de un solo uso de 5 minutos. Índices TTL.
- Registro dinámico con lista cerrada de retornos: el de Claude y loopback sin comparar el puerto. Limitado por IP y con caducidad para registros sin usar.
- La solicitud de autorización queda ligada al navegador que la inició y la página no se puede incrustar.
- Se descartó una clave fija en cabecera: es más simple, pero hay que copiarla a mano, no caduca y no identifica la conexión.
- CIMD evitaría guardar clientes. Se deja fuera porque Claude recurre a DCR cuando no se anuncia.

### Descubrimiento en Vercel
El `401` incluye la dirección de los metadatos del recurso, que puede estar bajo `/api/backend`. Los del servidor de autorización deben responder en `/.well-known/` de la raíz, que hoy atiende Next.js: se añaden una regla en `rewrites` antes de la general y una ruta en el servicio `backend`, como en la réplica. `PUBLIC_BASE_URL` fija las direcciones; no se deducen de la cabecera `Host`. Los nombres de host permitidos por el transporte salen de la misma variable.

### Confirmación en dos pasos
`prepare_action` devuelve el efecto y un código ligado a conexión, acción, objeto y versión o huella del contenido, válido 10 minutos y de un solo uso. `confirm_action` lo consume y se declara destructiva.

El código no prueba que una persona aprobó: el agente podría encadenar ambas llamadas. La aprobación humana la da el permiso que pide Claude antes de una herramienta destructiva, y la guía recomienda no marcarla como «permitir siempre». El código sí garantiza que se aplica exactamente lo resumido.

### Vistas con MCP Apps
Un único HTML autocontenido (sin red ni dependencias) dibuja las tres vistas con los datos del resultado, usando `textContent`. Reproduce el aspecto de CodeArena con sus tokens de color, pero es una representación, no la página real. Incrustar el sitio exigiría relajar `frame-ancestors` y no está disponible para todas las cuentas.

El laberinto también se genera como PNG con Pillow para que Claude lo vea. Todas las vistas incluyen texto.

### Generador de laberintos en Python
Se porta el generador de TypeScript y se comprueba la paridad con un archivo de ejemplos (semilla, tamaño, dificultad y puntos) generado desde el original. El panel conserva el suyo, con vista previa instantánea. Llevarlo solo al servidor obligaría a cambiar el editor y las pruebas de `qa/`.

### Skills servidas por el servidor
Archivos en `backend/app/mcp/skills/<nombre>/SKILL.md`: `crear-torneo`, `disenar-problemas`, `disenar-laberinto` y `dirigir-evento`. Se publican con la extensión del SDK y, para clientes sin ella, con `read_guide`, que lee los mismos archivos. Las instrucciones del servidor indican cuál consultar. Un test compara las herramientas citadas con las registradas.

### Contenido ajeno como datos
Nombres de equipo y usuario los escriben participantes y podrían contener órdenes para la IA. Se entregan en campos estructurados, nunca mezclados con texto de instrucciones; las guías lo advierten y toda acción dañina pasa por la confirmación. `get_problem` solo informa `has_decoy`; el texto del señuelo se pide con un parámetro.

## Risks / Trade-offs

- [La réplica no cubre Mongo ni OAuth] → se prueban en la vista previa antes de construir las herramientas.
- [Skills por MCP en beta y ayudante del SDK provisional] → versión fijada y `read_guide` como respaldo; ninguna herramienta depende de las skills.
- [Subir `pydantic` afecta a toda la API] → se hace en un paso aislado con la batería completa de tests.
- [Una IA influida por texto de participantes intenta una acción dañina] → confirmación, permiso del cliente, registro y revocación. El riesgo se reduce, no desaparece.
- [Enunciados y soluciones pasan por Claude] → es inherente a la función; la página de autorización lo dice.
- [Verificar compite con los envíos de un evento] → un caso a la vez con torneos activos.
- [Más escrituras y colecciones en Atlas M0] → índices TTL y registro de acciones con caducidad de 180 días.

## Migration Plan

1. Desplegar con `MCP_ENABLED` apagado: `/mcp` y OAuth responden 404.
2. Ejecutar `backend-db-bootstrap.yml` para crear índices.
3. Definir `PUBLIC_BASE_URL`, activar en un despliegue de vista previa con una base de pruebas y conectar Claude.
4. Activar en producción sin torneos activos.

Para revertir basta apagar `MCP_ENABLED`; los torneos publicados son normales y no dependen del MCP. No hay migración de datos.

## Open Questions

- Si el plan y la versión de Claude del administrador ya cargan skills desde conectores. No cambia el diseño: si no, se usa `read_guide`.
