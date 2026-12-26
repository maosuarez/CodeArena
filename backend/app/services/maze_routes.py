"""Cálculos sobre el grafo y el recorrido del laberinto."""
import heapq
from datetime import datetime

from app.services.schedule import parse_dt


def cheapest_route(config: dict) -> int | None:
    """Costo de la ruta más barata del inicio a la meta, o None si no hay. Las
    puertas se cruzan en ambos sentidos y se pagan una sola vez."""
    doors: dict[str, list[tuple[str, int]]] = {}
    for d in config.get("doors", []):
        doors.setdefault(d["from_node"], []).append((d["to_node"], d["cost"]))
        doors.setdefault(d["to_node"], []).append((d["from_node"], d["cost"]))
    best: dict[str, int] = {}
    queue = [(0, config["startNodeId"])]
    while queue:
        cost, node = heapq.heappop(queue)
        if node in best:
            continue
        best[node] = cost
        for neighbour, price in doors.get(node, []):
            if neighbour not in best:
                heapq.heappush(queue, (cost + price, neighbour))
    return best.get(config["goalNodeId"])


def progress_as_of(progress: dict, cutoff: datetime | None) -> dict:
    """Posición, puertas y gasto que tenía el equipo en `cutoff`. Se deshacen los
    pasos posteriores, así que también sirve con progresos sin historia completa."""
    later = [
        step for step in progress.get("history", [])
        if cutoff is not None and (parse_dt(step.get("at")) or cutoff) >= cutoff
    ]
    if not later:
        return progress
    opened = {step["door"] for step in later if step["opened"]}
    return {
        **progress,
        "currentNodeId": later[0]["from"],
        "unlockedDoors": [d for d in progress.get("unlockedDoors", []) if d not in opened],
        "spentPoints": progress.get("spentPoints", 0) - sum(step["cost"] for step in later),
    }
