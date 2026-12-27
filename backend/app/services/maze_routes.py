"""Cálculos sobre el grafo y el recorrido del laberinto."""
import heapq
from datetime import datetime

from app.services.schedule import parse_dt
from app.services.scoring import minimum_total


def cheapest_path(config: dict) -> tuple[int, list[str]] | None:
    """Costo y puertas de la ruta más barata del inicio a la meta, o None si no hay.
    Las puertas se cruzan en ambos sentidos y se pagan una sola vez."""
    doors: dict[str, list[tuple[str, int, str]]] = {}
    for d in config.get("doors", []):
        doors.setdefault(d["from_node"], []).append((d["to_node"], d["cost"], d["id"]))
        doors.setdefault(d["to_node"], []).append((d["from_node"], d["cost"], d["id"]))
    best: dict[str, tuple[int, list[str]]] = {}
    queue: list[tuple[int, str, list[str]]] = [(0, config["startNodeId"], [])]
    while queue:
        cost, node, path = heapq.heappop(queue)
        if node in best:
            continue
        best[node] = (cost, path)
        for neighbour, price, door in doors.get(node, []):
            if neighbour not in best:
                heapq.heappush(queue, (cost + price, neighbour, [*path, door]))
    return best.get(config["goalNodeId"])


def cheapest_route(config: dict) -> int | None:
    path = cheapest_path(config)
    return path[0] if path else None


def route_warning(config: dict, competition: dict | None) -> str | None:
    """Aviso si la meta no se alcanza, o no con lo que gana seguro quien resuelva todo."""
    cheapest = cheapest_route(config)
    if cheapest is None:
        return "No hay ninguna ruta entre el inicio y la meta."
    if competition and cheapest > (guaranteed := minimum_total(competition)):
        return (
            f"La ruta más barata cuesta {cheapest} puntos, pero un equipo que resuelva todo tarde y con "
            f"fallos puede ganar solo {guaranteed}. Abarata puertas para que la meta siempre sea alcanzable."
        )
    return None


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
