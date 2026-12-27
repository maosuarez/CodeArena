# Tasks

## 1. Acceso

- [x] 1.1 Cambiar los límites de login y registro; verificar con tests de 200 registros y de fuerza bruta
- [x] 1.2 Renovar el token de forma deslizante en backend y `lib/api.ts`; verificar con un test de token a medio vencer

## 2. Servicios externos

- [x] 2.1 Limitar la publicación MQTT a 400 ms; verificar con `qa/probes/outages.py`
- [x] 2.2 Separar error del juez y respuesta incorrecta, y evaluar en paralelo con presupuesto; verificar con tests de juez caído y de 30 casos
- [x] 2.3 Hacer que `/health` compruebe Mongo; verificar con `qa/probes/outages.py`

## 3. Lecturas y marcador

- [x] 3.1 Agrupar consultas en vista privada y laberinto; verificar con un test que cuenta consultas
- [x] 3.2 Añadir sondeo de respaldo en ranking y competencia; verificar con los tests de Playwright de broker caído y posición

## 4. Dependencias y CI

- [x] 4.1 Actualizar Next.js a la última 15.5.x; verificar que `npm audit --omit=dev` no reporta críticas y que el build pasa
- [x] 4.2 Añadir workflow de tests, lint y build; verificado en los push a `main`
- [ ] 4.3 Verificar que también corre en un pull request

## 5. Integración

- [x] 5.1 Repetir la carga de `qa/probes/probe.py`; verificar p95 menor de 2 s en las tres lecturas
