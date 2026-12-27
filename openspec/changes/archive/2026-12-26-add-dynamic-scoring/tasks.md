# Tasks

## 1. Cálculo

- [x] 1.1 Implementar la fórmula en `services/scoring.py`; verificar con tests de todos los ejemplos de la spec
- [x] 1.2 Añadir la política a los modelos de competencia; verificar que sin política el puntaje es fijo

## 2. Registro y asignación

- [x] 2.1 Crear `attempts` con índice y registrar cada veredicto; verificar que no cuentan compilación, fallos del juez ni el primer caso, y que el tiempo excedido sí
- [x] 2.2 Asignar posición y puntos en tres pasos con recuperación; verificar con aceptados simultáneos y con una caída simulada
- [x] 2.3 Actualizar `docs/context.md`; verificar que la fórmula coincide con la spec

## 3. Interfaz

- [x] 3.1 Añadir la política al asistente y a la edición, e indicar que el caso 1 es el ejemplo; verificar con Playwright
- [x] 3.2 Mostrar valor actual, fallos y desglose; verificar con Playwright
- [x] 3.3 Advertir si el laberinto es inalcanzable; verificar con un test de ruta mínima

## 4. Integración

- [x] 4.1 Simular 20 equipos con fallos en el stack de `qa/`; verificar que el ranking coincide con el cálculo esperado
