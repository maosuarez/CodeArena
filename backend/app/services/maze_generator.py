"""Generador de laberintos. Port de frontend/src/lib/maze-generator.ts: la misma
semilla da el mismo laberinto en los dos (tests/fixtures/mazes.json lo comprueba).
Las reglas están explicadas allí; si cambia uno, hay que cambiar el otro."""
import math
from typing import Literal

from app.services.maze_routes import cheapest_route

MazeSize = Literal["short", "medium", "long"]
Difficulty = Literal["easy", "medium", "hard"]

LAYOUT = {"short": (6, 3), "medium": (10, 4), "long": (14, 5)}
RULES = {"easy": (0.4, 0.15), "medium": (0.6, 0.3), "hard": (0.8, 0.45)}
DEFAULT_BUDGET = 1000
NAMES = (
    "Claro Sendero Arroyo Roble Molino Granja Colina Ermita Cascada Pinar Huerto Laguna Establo Vivero Prado Zarzal "
    "Gruta Túnel Mina Cristal Lago Pozo Fósil Abismo Eco Caverna Géiser Cantera Sima Grieta Cuarzo Galería "
    "Forja Puente Muralla Foso Mercado Plaza Taller Archivo Capilla Jardín Cuartel Armería Patio Herrería Teatro Acueducto "
    "Torre Balcón Mirador Campana Terraza Bóveda Trono Cúpula Faro Nevado Refugio Cornisa Glaciar Pico Ventisca Nido"
).split()
NAMES_PER_ZONE = 16
_MASK = 0xFFFFFFFF


def _seeded(seed: int):
    state = seed & _MASK

    def random() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & _MASK
        t = ((state ^ (state >> 15)) * (1 | state)) & _MASK
        t = ((t + (((t ^ (t >> 7)) * (61 | t)) & _MASK)) & _MASK) ^ t
        return (t ^ (t >> 14)) / 4294967296
    return random


def _round(value: float) -> int:
    """Como Math.round: los medios siempre suben."""
    return math.floor(value + 0.5)


def _base36(number: int) -> str:
    digits = ""
    while number:
        number, rest = divmod(number, 36)
        digits = "0123456789abcdefghijklmnopqrstuvwxyz"[rest] + digits
    return digits or "0"


def generate_maze(size: MazeSize, difficulty: Difficulty, budget: int, seed: int) -> dict:
    """`budget`: puntos garantizados a quien resuelva todos los problemas."""
    columns, lanes = LAYOUT[size]
    share, prune = RULES[difficulty]
    random = _seeded(seed)
    middle, tag = (lanes - 1) / 2, _base36(seed)

    pool = []
    for zone in range(4):
        names = [(random(), n) for n in NAMES[zone * NAMES_PER_ZONE:(zone + 1) * NAMES_PER_ZONE]]
        pool.append([n for _, n in sorted(names, key=lambda pair: pair[0])])

    nodes: list[dict] = []
    grid: list[list[int]] = []
    for c in range(columns):
        edge = c in (0, columns - 1)
        rows = [middle] if edge else list(range(lanes))
        if not edge:
            keep = min(max(3, lanes - 1), 2 + math.floor(random() * (lanes - 1)))
            while len(rows) > keep:
                rows.pop(math.floor(random() * len(rows)))
        grid.append([])
        for row in rows:
            x = 4 + (c * 92) / (columns - 1) + (0 if edge else (random() - 0.5) * (18 / columns))
            y = 50 + (row - middle) * 20 + (0 if edge else (random() - 0.5) * 5)
            zone = pool[min(3, math.floor(x / 25))]
            if edge:
                label = "Entrada" if c == 0 else "Meta"
            else:
                label = zone.pop() if zone else f"Sala {len(nodes)}"
            grid[-1].append(len(nodes))
            nodes.append({"id": f"n{tag}-{len(nodes)}", "label": label,
                          "x": _round(x * 10) / 10, "y": _round(y * 10) / 10})

    doors: list[dict] = []
    weights: list[int] = []
    for start, end in zip(grid, grid[1:]):
        links = [(start[0], end[0])]
        i = j = 0
        while i < len(start) - 1 or j < len(end) - 1:
            roll = random()
            if j == len(end) - 1 or (i < len(start) - 1 and roll < 0.38):
                i += 1
            elif i == len(start) - 1 or roll < 0.76:
                j += 1
            else:
                i, j = i + 1, j + 1
            links.append((start[i], end[j]))
        for k in range(len(links) - 1, -1, -1):
            entries = sum(link[1] == links[k][1] for link in links)
            if entries > 1 and random() < prune:
                links.pop(k)
        for a, b in links:
            doors.append({"id": f"d{tag}-{len(doors)}", "from_node": nodes[a]["id"], "to_node": nodes[b]["id"],
                          "cost": 1, "label": ""})
            weights.append((3, 4, 5, 6, 8)[math.floor(random() * 5)])

    graph = {"nodes": nodes, "doors": doors, "startNodeId": nodes[0]["id"], "goalNodeId": nodes[-1]["id"]}
    target = (budget if budget > 0 else DEFAULT_BUDGET) * share
    step = 5 if target / columns >= 20 else 1

    def priced(scale: float) -> dict:
        return {**graph, "doors": [
            {**d, "cost": max(step, _round(w * scale / step) * step)} for d, w in zip(doors, weights)
        ]}

    scale = target / cheapest_route({**graph, "doors": [{**d, "cost": w} for d, w in zip(doors, weights)]})
    maze = priced(scale)
    for _ in range(100):  # el redondeo puede encarecer un poco la ruta
        if cheapest_route(maze) <= target:
            break
        scale *= 0.97
        maze = priced(scale)
    return maze
