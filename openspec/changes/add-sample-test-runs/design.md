# Design

## Context

Los casos viven en `competition_testcases` y nunca salían del servidor. El primero ya se consideraba el ejemplo del enunciado.

## Decisions

- **Marca `sample` en cada caso**, no un contador por problema: viaja con el caso al copiarlo del banco y no depende del orden. Sin marcas, el visible es el primero, así que no hay que migrar datos.
- **Se evalúan primero los visibles.** El número de caso del veredicto coincide con el que ve el participante, y basta comparar con la cantidad de visibles para saber si penaliza.
- **Los casos visibles se piden al abrir el problema** y no con la competencia, para no cargar los casos de todos los problemas en cada actualización.
- **Probar no registra un intento.** Un intento en evaluación retrasa el cierre de la competencia y los fallidos restan.
- **Solo se devuelve la salida del programa en los casos visibles.** En un envío, los ocultos siguen informando únicamente el número del caso.

## Risks

- Si todos los casos son visibles, se puede acertar escribiendo las respuestas fijas: el panel lo advierte.
