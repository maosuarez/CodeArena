# Estudio: plataformas de competencias de código

Diciembre de 2026. Compara cómo puntúan, penalizan y protegen sus eventos, y qué conviene llevar a Code Arena.

**Confianza de los datos.** ✅ leído en la página citada. 🌐 leído en la página oficial desde otra sesión con navegador, según su informe del 26 de diciembre de 2026. 🔎 visto solo en resultados de búsqueda.

## Cómo puntúan

| Plataforma | ¿Vale más resolver antes? | ¿Cuánto cuesta fallar? | Qué no penaliza |
|---|---|---|---|
| Codeforces Div. 1 y 2 🌐 | Sí: baja 0,4 % por minuto, con mínimo del 30 % | 50 puntos fijos por fallo | Compilación, fallo del juez y primer pretest |
| Codeforces Educational y Div. 3 🌐 | No; el tiempo desempata | 10 min por fallo | Problemas no resueltos |
| LeetCode 🌐 | No; el tiempo desempata | 5 min por fallo | Compilación, error interno, "Timeout" (*) y problemas no resueltos |
| ICPC (reglas NAC 2021) ✅ | No; el tiempo desempata | 20 min por fallo | Compilación, fallo del juez y problemas no resueltos |
| AtCoder ABC 380 ✅ | No; el tiempo desempata | 5 min por fallo | Compilación 🔎 |
| CTFd (seguridad) ✅ | Baja cuantos más resuelven, **también para quien ya resolvió** | No es parte de esta fórmula | No aplica |
| HackerRank 🔎 | No; según casos superados | Cuenta el mejor envío | No aplica |
| omegaUp 🔎 | Configurable | Configurable | Sin confirmar |
| **Code Arena hoy** ✅ | No | Nada | Todo |

(*) Las reglas de LeetCode sí cuentan "Time Limit Exceeded" 🔎, así que "Timeout" parece referirse a un fallo del sistema. Por confirmar.

Cuatro patrones se repiten:

1. **Fallar cuesta solo si al final se resuelve.**
2. **Compilar mal no cuenta.**
3. **Hay un mínimo.** Codeforces usa el 30 %.
4. **El costo de fallar es fijo**, no proporcional al valor del problema.

## Propuesta de puntaje

`puntos = máximo entre 30 % de la base y (valor por orden − descuento por fallos)`

- **Orden:** baja 5 % por cada equipo que resolvió antes, hasta el 50 %.
- **Fallos:** cada uno descuenta el 10 % de lo que vale un problema fácil, igual en todos los problemas.
- **No penalizan:** compilación, fallos del juez y fallar el primer caso de prueba, que debe ser el ejemplo del enunciado.

Ejemplo con problemas de 100, 200 y 300 puntos; cada fallo cuesta 10:

| Problema de 300 puntos | 0 fallos | 2 fallos | 5 fallos |
|---|---|---|---|
| 1.º en resolver | 300 | 280 | 250 |
| 4.º | 255 | 235 | 205 |
| 10.º | 165 | 145 | 115 |
| 11.º o posterior | 150 | 130 | 100 |

- **Qué cambió con el informe:** antes cada fallo restaba el 10 % de la base. En un problema difícil eran 30 puntos por intento, un castigo excesivo justo donde fallar es normal.
- **El descuento por orden es propio de Code Arena.** Codeforces, LeetCode, ICPC y AtCoder no lo usan; lo más parecido es CTFd. Responde a la idea de que resolver después valga menos.
- **Con 10 equipos o menos** el mínimo del 50 % por orden no se activa: el último recibe el 55 %.
- **Empates:** no los hay. Si dos equipos aciertan a la vez, el sistema asigna una posición a cada uno; la diferencia es del 5 %.
- **Diferencia con CTFd:** los puntos ganados no bajan, porque se gastan en el laberinto.
- **Efecto en el laberinto:** se reparten menos puntos. En la demo la meta cuesta 600 y tres equipos reúnen 600 justos; con un solo fallo ya no llegarían. Hay que abaratar puertas.

Los valores son un punto de partida y se configuran por competencia.

## IA y plagio

- **Codeforces** 🌐 permite traducir literalmente el enunciado, autocompletado tipo Copilot y código de entrada y salida. Prohíbe dar el enunciado a una IA, depurar con ella y generar la lógica. No publica una sanción concreta.
- **LeetCode** 🌐 prohíbe la IA, incluido pegar enunciados o casos. Desde el 3 de enero de 2027 veta 30, 90 y 180 días, y de forma permanente a la cuarta. Una persona revisa cada caso antes de sancionar.
- **Los detectores no bastan.** Un estudio de 2025 sobre un solo curso concluye que Moss y similares no identifican de forma fiable el código de IA. Pedir una explicación del código fue lo más eficaz ✅.

### Reglas propuestas para Code Arena

1. Se permite el autocompletado básico del editor.
2. Se prohíbe dar el enunciado, los casos o el código a una IA, y usarla para la lógica o para depurar.
3. La similitud entre códigos solo abre una revisión; decide una persona tras pedir al equipo que explique su solución.
4. Sanción escalonada: anular el problema, descalificar del evento y vetar del siguiente.
5. Las reglas y sanciones se anuncian antes de empezar.

Las instrucciones ocultas siguen siendo un disuasivo, no una prueba suficiente.

## Qué adoptar

| Prioridad | Mejora | Referencia | Estado |
|---|---|---|---|
| 1 | Puntaje por orden y penalización fija | CTFd, Codeforces | Propuesta `add-dynamic-scoring` |
| 1 | Registro de todos los intentos con su código | Necesario para revisar plagio y reclamos | Incluido en `add-dynamic-scoring` |
| 2 | Congelar el ranking los últimos 20 a 30 min | ICPC congela la última hora 🌐 | Propuesta `freeze-final-ranking` |
| 2 | Aclaraciones: preguntar al jurado y responder a todos | ICPC 🌐 | Por proponer |
| 2 | Probar con los ejemplos sin costo | Criterio propio; no se confirmó cómo lo tratan otras plataformas | Propuesta `add-sample-test-runs` |
| 2 | Reglas de IA visibles y aceptadas al inscribirse | LeetCode, Codeforces 🌐 | Por proponer |
| 3 | Reevaluar un problema con un caso de prueba erróneo | DOMjudge 🔎 | Por proponer |
| 4 | Práctica tras el evento e historial por usuario | Codeforces 🔎 | Por proponer |

**Al congelar el ranking** cada equipo sigue viendo sus puntos y su saldo del laberinto. También hay que congelar el valor mostrado de los problemas, los eventos en vivo y la posición de rivales en el laberinto, porque revelan quién avanza. Si el podio del laberinto se completa en ese tramo, las llegadas se guardan en secreto y se juega hasta la hora final.

**Lo que no conviene copiar:** *hacks* entre participantes, rating global y puntaje parcial. Añaden complejidad pensada para comunidades permanentes, no para eventos puntuales.

**Lo que ya distingue a Code Arena:** el laberinto. Ninguna de las plataformas consultadas mostró un modo parecido.

## Fuentes

Leídas ✅
- [CTFd: dynamic value](https://docs.ctfd.io/docs/custom-challenges/dynamic-value)
- [Kattis: reglas NAC 2021](https://nac21.kattis.com/contests/nac21/rules)
- [AtCoder ABC 380](https://atcoder.jp/contests/abc380)
- [The Failure of Plagiarism Detection in Competitive Programming](https://arxiv.org/html/2505.08244v1) (lectura parcial)

Leídas desde otra sesión 🌐
- [Codeforces: reglas de puntaje](https://codeforces.com/blog/entry/4088)
- [Codeforces: regla sobre IA](https://codeforces.com/blog/entry/133941)
- [LeetCode: reglas de concursos](https://leetcode.com/discuss/post/951105/)
- ICPC: aclaraciones y marcador congelado; el informe no incluyó enlace

Solo en resultados de búsqueda 🔎
- [AtCoder ABC 183](https://atcoder.jp/contests/abc183)
- [DOMjudge: manual de equipos](https://www.cs.umd.edu/Outreach/hsContest25/domjudge-team-manual.pdf)
- [HackerRank: concursos](https://www.hackerrank.com/contest)
- [omegaUp: gestión de concursos](https://omegaup.github.io/documentation/en/features/contests/managing-contests)
