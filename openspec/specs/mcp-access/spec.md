# mcp-access Specification

## Purpose
Define quién puede conectar un agente de IA a la administración de CodeArena, cómo se autoriza y cómo se controla lo que hace.

## Requirements

### Requirement: Conexión por URL
El sistema SHALL permitir que un administrador conecte un cliente MCP compatible usando solo una URL, sin instalar programas ni copiar claves.

#### Scenario: Primera conexión
- **WHEN** el administrador agrega la URL en Claude y pulsa conectar
- **THEN** se abre CodeArena, inicia sesión si hace falta, autoriza y vuelve a Claude con las herramientas disponibles

#### Scenario: Conexión sin autorizar
- **WHEN** un cliente llama al servidor sin credencial válida
- **THEN** recibe un rechazo que le indica cómo iniciar la autorización y ningún dato

### Requirement: Autorización explícita
El sistema MUST mostrar, antes de autorizar, el nombre declarado por el cliente, el sitio al que se enviará el acceso y lo que podrá hacer, y MUST NOT conceder acceso sin una acción del administrador.

#### Scenario: Rechazo
- **WHEN** el administrador pulsa rechazar
- **THEN** el cliente recibe la negativa y no se crea ninguna conexión

#### Scenario: Destino desconocido
- **WHEN** un cliente pide enviar el acceso a un sitio que no es Claude ni el propio equipo del administrador
- **THEN** el sistema rechaza la solicitud

### Requirement: Solo administradores
El sistema MUST comprobar en cada llamada que la cuenta sigue siendo administradora.

#### Scenario: Participante
- **WHEN** un participante intenta autorizar un cliente
- **THEN** se rechaza y no se crea la conexión

#### Scenario: Permiso retirado
- **WHEN** una cuenta conectada deja de ser administradora
- **THEN** su siguiente llamada se rechaza

### Requirement: Credenciales separadas
Las credenciales del agente MUST servir solo para el servidor MCP, y las de la sesión web MUST NOT servir en él. El sistema MUST NOT guardar las credenciales del agente en texto legible.

#### Scenario: Uso cruzado
- **WHEN** se usa la credencial del agente en la API web, o la de la web en el servidor MCP
- **THEN** la petición se rechaza

### Requirement: Conexión duradera
El sistema SHALL renovar el acceso de un agente en uso sin volver a pedir autorización, y MUST invalidar la conexión si se reutiliza una credencial de renovación ya gastada.

#### Scenario: Uso al día siguiente
- **WHEN** el administrador retoma la conversación un día después
- **THEN** las herramientas funcionan sin iniciar sesión otra vez

#### Scenario: Renovación robada
- **WHEN** se presenta una credencial de renovación ya usada
- **THEN** toda la conexión queda revocada

### Requirement: Revocación
El sistema SHALL mostrar al administrador sus conexiones con nombre, fecha y último uso, y SHALL permitir revocarlas con efecto inmediato.

#### Scenario: Revocar
- **WHEN** el administrador revoca una conexión
- **THEN** la siguiente llamada de ese cliente se rechaza

### Requirement: Registro de acciones
El sistema SHALL registrar cada cambio hecho por un agente con cuenta, conexión, acción, objeto afectado, resultado y hora, y MUST NOT incluir en el registro enunciados, casos, soluciones ni códigos de equipo.

#### Scenario: Revisar lo hecho
- **WHEN** el administrador abre la actividad de IA en el panel
- **THEN** ve los cambios recientes en orden, incluidos los que fallaron
