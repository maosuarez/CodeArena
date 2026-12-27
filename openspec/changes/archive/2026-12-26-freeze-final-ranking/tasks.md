# Tasks

## 1. Corte y visibilidad

- [x] 1.1 Añadir la configuración y el cálculo del corte; verificar con tests de duración inválida y competencia antigua
- [x] 1.2 Aplicar el filtro de visibilidad a ranking, competencia y listados; verificar con tests como público, equipo y admin

## 2. Laberinto y eventos

- [x] 2.1 Guardar la historia de movimientos y mostrar posiciones del corte; verificar con un test de rival
- [x] 2.2 Mantener activa la competencia con el podio completo durante el congelamiento; verificar con tests antes y durante el corte
- [x] 2.3 Desviar los eventos al canal del equipo sin detalle; verificar que nada llega al canal de la competencia

## 3. Revelación e interfaz

- [x] 3.1 Añadir la acción de revelar y la vista real del admin; verificar con tests de permisos
- [x] 3.2 Mostrar avisos en ranking, competencia y laberinto; verificar con Playwright
- [x] 3.3 Actualizar `docs/context.md`; verificar que describe el cierre durante el congelamiento

## 4. Integración

- [x] 4.1 Simular en `qa/` una competencia que completa el podio congelada; verificar que ninguna respuesta pública cambia hasta revelar
