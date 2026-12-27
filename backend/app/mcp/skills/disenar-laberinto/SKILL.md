---
name: disenar-laberinto
description: Crea y ajusta el laberinto de un torneo de CodeArena y lo muestra como imagen. Úsala cuando hablen del laberinto, mapa, salas, puertas, precios o meta.
---
# Diseñar el laberinto

Los equipos gastan los puntos que ganan en abrir puertas. Quien llega primero a la meta gana, así que los precios deciden
cuánto pesa resolver ejercicios y cuánto elegir bien el camino.

## Generarlo

Hazlo cuando los ejercicios y puntajes estén definidos, porque los precios se calculan con ellos. Usa `generate_maze`:

| Elección | Efecto |
| - | - |
| `short`, `medium`, `long` | Para eventos de hasta 1 hora, de 1 a 3 horas, o más largos |
| `easy` | Llegar cuesta el 40 % de los puntos garantizados |
| `medium` | El 60 % |
| `hard` | El 80 %: casi hay que resolverlo todo |
| Niebla | Cada equipo ve solo lo que explora. Recomendada |
| Meta oculta | No se reconoce hasta pisarla. Más tensión, más frustración para principiantes |

Muéstralo con `preview_maze`. Si no convence, vuelve a generar: cada vez sale distinto.

## Revisarlo

En la imagen comprueba que haya caminos alternativos y que las salas no se tapen. El costo de la ruta más barata no debe
superar los puntos garantizados; si aparece ese aviso, explícalo y propón abaratar puertas.

## Ajustarlo a mano

`save_maze` recibe el laberinto completo. Parte de los datos de `preview_maze` y cambia solo lo pedido. Conserva los nombres
de las salas: si cambian con el torneo en juego, los equipos que estén ahí vuelven al inicio.

Si cambian los ejercicios o los puntos después, revisa el laberinto otra vez.
