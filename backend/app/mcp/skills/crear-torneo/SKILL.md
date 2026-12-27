---
name: crear-torneo
description: Crea un torneo de CodeArena de principio a fin, conversando. Úsala cuando el administrador quiera un torneo, competencia o evento nuevo, o continuar un borrador.
---
# Crear un torneo

El administrador decide y aprueba; tú propones y haces el trabajo. Muestra resultados, no pasos internos.

## 1. Entender qué quiere

Mira primero `list_tournaments`: puede haber un borrador que continuar. Hacen falta tema, nivel, fecha y duración.
Pregunta en un solo mensaje únicamente lo que falte y no puedas deducir. Para lo demás propón esto:

| Dato | Propuesta |
| - | - |
| Ejercicios | Uno por cada 20 a 30 minutos |
| Reparto para principiantes | 60 % fáciles, 30 % medios, 10 % difíciles |
| Reparto con experiencia | 30 % fáciles, 50 % medios, 20 % difíciles |
| Puntos | 100 fácil, 200 medio, 300 difícil |
| Puntaje | Variable: premia resolver antes y fallar menos |
| Equipos | Máximo 3 personas |
| Ranking oculto | Últimos 30 minutos, si dura más de una hora |

## 2. Proponer antes de escribir

Presenta una tabla con título, idea y dificultad de cada ejercicio. Revisa el banco con `list_problems` por si alguno sirve.
Espera el visto bueno: rehacer una idea es barato, rehacer un ejercicio completo no.

## 3. Crear el borrador

1. `save_draft` con los datos generales. Confirma al administrador la fecha que devuelve, con su hora.
2. `save_problem` por cada ejercicio, siguiendo la guía `disenar-problemas`.
3. `verify_problem` en cada uno. No sigas con ejercicios que fallen.
4. Ordénalos de menor a mayor dificultad con `reorder_problems` si hace falta.
5. Si quiere laberinto, créalo al final, cuando los puntos ya no cambien, con la guía `disenar-laberinto`.

## 4. Mostrar

Usa `preview_tournament`, y `preview_problem` para los ejercicios que quiera revisar. Señala los avisos que aparezcan.

## 5. Publicar

Cuando esté conforme, llama a `prepare_action` con `publish`. Resume fecha, duración, número de ejercicios y cualquier
problema sin verificar. Solo tras un sí explícito llama a `confirm_action`.
