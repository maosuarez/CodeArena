# Tasks

## 1. Base

- [x] 1.0 Probar MCP en Vercel con una réplica aislada; verificado con el cliente oficial y Claude Code
- [x] 1.1 Subir `pydantic`, añadir `mcp[skills]` y `Pillow` con versión fija; verificar que pasa toda la batería del backend
- [x] 1.2 Montar `/mcp` sin estado tras `MCP_ENABLED`, con una herramienta y una skill de prueba; verificar con un test que responde sin ejecutar `lifespan` y que apagado da 404
- [ ] 1.3 Añadir la regla y la ruta de `/.well-known/` en `vercel.json` y `PUBLIC_BASE_URL`; verificar en un despliegue de vista previa que responden los metadatos, la herramienta y el archivo de la skill

## 2. Acceso

- [x] 2.1 Implementar el proveedor OAuth sobre Mongo con índices y TTL; verificar con tests PKCE, código de un solo uso, rotación, reutilización de la renovación y tokens guardados como hash
- [x] 2.2 Restringir retornos y limitar registros; verificar con tests el retorno de Claude, loopback con puerto variable y un sitio ajeno
- [x] 2.3 Comprobar administrador en cada llamada y separar credenciales; verificar con tests participante, permiso retirado y uso cruzado
- [x] 2.4 Crear la página `/admin/connect`; verificar con Playwright iniciar sesión, autorizar, rechazar y entrar como participante, en ambos temas
- [x] 2.5 Registrar acciones y añadir al panel conexiones y actividad de IA; verificar que revocar corta la siguiente llamada y que el registro no guarda contenido sensible
- [ ] 2.6 Conectar Claude Desktop y Claude Code al despliegue de vista previa; verificar que ambos listan herramientas y renuevan el acceso

## 3. Consulta

- [x] 3.1 Implementar las herramientas de consulta con anotaciones de solo lectura; verificar con tests que no salen correos, contraseñas ni códigos de equipo
- [x] 3.2 Separar el señuelo del enunciado; verificar con un test que solo llega al pedirlo

## 4. Creación

- [x] 4.1 Crear borradores con versión y lista de faltantes; verificar con tests que ninguna ruta pública los muestra y que un dato inválido no cambia nada
- [x] 4.2 Implementar agregar, editar, reordenar y quitar problemas en borrador, torneo publicado y banco; verificar que los demás problemas no cambian
- [x] 4.3 Guardar soluciones de referencia; verificar con tests que no aparecen en ninguna respuesta de participante ni evento, y que se borran con su torneo
- [x] 4.4 Implementar `verify_problem` con tandas y concurrencia reducida; verificar con tests caso incorrecto, juez caído, torneo activo y caducidad al cambiar casos en el panel
- [x] 4.5 Portar el generador de laberintos; verificar la paridad con ejemplos generados por el TypeScript y la meta alcanzable con muchas semillas
- [x] 4.6 Interpretar fechas en hora de Bogotá; verificar con tests con y sin zona

## 5. Confirmación y evento

- [x] 5.1 Implementar `prepare_action` y `confirm_action`; verificar con tests vencimiento, doble uso, contenido cambiado, y otra acción, objeto o conexión
- [x] 5.2 Publicar borradores sin duplicar; verificar con tests dos confirmaciones simultáneas y un fallo a mitad de camino
- [x] 5.3 Conectar editar, extender, cerrar, revelar, eliminar y equipos con las rutas existentes; verificar que las reglas y los eventos coinciden con el panel
- [x] 5.4 Exigir confirmación para cambiar un torneo activo desde cualquier herramienta; verificar con un test por herramienta

## 6. Vistas previas

- [x] 6.1 Crear la vista HTML de torneo, problema y laberinto; verificar con capturas en ambos temas y con un enunciado que contiene HTML
- [x] 6.2 Generar el laberinto en PNG y el resumen en texto; verificar que la ruta marcada coincide con la más barata
- [ ] 6.3 Verificar en Claude Desktop que las tres vistas se muestran en la conversación

## 7. Skills

- [x] 7.1 Escribir las cuatro guías, las instrucciones del servidor y `read_guide`; verificar con un test que solo citan herramientas existentes
- [ ] 7.2 Verificar en Claude Code que las skills se listan y cargan desde el servidor, y en Claude Desktop cuando aparezcan

## 8. Integración

- [ ] 8.1 Añadir a `qa/` un cliente MCP que recorra crear, verificar, previsualizar, publicar y revelar contra la aplicación real; verificar que `qa/down.sh --purge` borra lo creado
- [ ] 8.2 Crear en Claude Desktop un torneo completo solo conversando y revisarlo en el panel y como participante
- [x] 8.3 Documentar conexión, permisos recomendados, revocación y variables en `DEPLOY.md` y `CLAUDE.md`
- [x] 8.4 Borrar `qa/probes/mcp-vercel/`, ya sustituida por el servidor real
- [x] 8.5 Ejecutar tests del backend, lint, compilación y pruebas de navegador
