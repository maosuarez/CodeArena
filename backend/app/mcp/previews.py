"""Lo que se ve en la conversación: datos para la vista HTML, imagen y texto."""
import io
from pathlib import Path

from mcp.server.mcpserver import Image
from mcp_types import CallToolResult, ImageContent, TextContent
from PIL import Image as Canvas, ImageDraw, ImageFont

from app.mcp.content import Tournament, maze_summary, problem_detail, tournament_summary
from app.services.maze_routes import cheapest_path

VIEW_URI = "ui://codearena/preview.html"
VIEW_HTML = (Path(__file__).parent / "preview.html").read_text(encoding="utf-8")

# La fuente que trae Pillow no dibuja tildes, y el servidor no tiene otras.
_FONT = Path(__file__).parent / "noto-sans-latin.ttf"
_LABELS = {"easy": "fácil", "medium": "medio", "hard": "difícil"}
_ZONES = ("#3f8f68", "#3d7fae", "#8a63b8", "#a9773a")  # bosque, cuevas, ciudadela y cumbre
_SIZE, _MARGIN = (1400, 760), 70


def _result(kind: str, data: dict, text: str, *images: ImageContent) -> CallToolResult:
    return CallToolResult(content=[TextContent(type="text", text=text), *images],
                          structured_content={"kind": kind, **data})


def tournament_preview(t: Tournament) -> CallToolResult:
    s = tournament_summary(t)
    lines = [
        f"{s['title'] or 'Sin título'} · {s['status']}", f"{s['start'] or 'sin fecha'} → {s['end'] or 'sin fin'}",
        f"{s['total_problems']} problemas, {s['total_points']} puntos: "
        + ", ".join(f"{n} {_LABELS[d]}" for d, n in s["problems_by_difficulty"].items()),
        *(f"- {p['title']} ({_LABELS[p['difficulty']]}, {p['points']} puntos, "
          f"{'verificado' if p['verified'] else 'sin verificar'})" for p in s["problems"]),
        *(f"Falta: {m}" for m in s.get("missing_to_publish", [])), *(f"Aviso: {w}" for w in s["warnings"]),
    ]
    return _result("tournament", s, "\n".join(lines))


def problem_preview(problem: dict, cases: list[dict], solution: dict | None) -> CallToolResult:
    d = problem_detail(problem, cases, solution)
    text = (f"{d['title']} ({_LABELS[d['difficulty']]}). {len(d['visible_cases'])} casos visibles y "
            f"{len(d['hidden_cases']) + d['hidden_cases_omitted']} ocultos. "
            f"{'Verificado' if d['verified'] else 'Sin verificar'} con el juez.\n\n{d['statement']}")
    return _result("problem", d, text)


def maze_preview(t: Tournament) -> CallToolResult:
    path = cheapest_path(t.maze)
    route = path[1] if path else []
    data = {"title": t.doc.get("title"), **maze_summary(t), "route": route,
            # `doors` deja de ser la cantidad y pasa a ser la lista.
            **{k: t.maze[k] for k in ("nodes", "doors", "startNodeId", "goalNodeId")}}
    names = {n["id"]: n["label"] for n in t.maze["nodes"]}
    lines = [
        f"{data['rooms']} salas y {len(t.maze['doors'])} puertas. Ruta más barata: {data['cheapest_route']} puntos; "
        f"garantizados: {data['guaranteed_points']}.",
        *(f"- {names.get(d['from_node'])} ↔ {names.get(d['to_node'])}: {d['cost']}"
          f"{' (ruta más barata)' if d['id'] in route else ''}" for d in t.maze["doors"]),
    ]
    image = Image(data=draw_maze(t.maze, set(route)), format="png").to_image_content()
    return _result("maze", data, "\n".join(lines), image)


def draw_maze(maze: dict, route: set[str]) -> bytes:
    canvas = Canvas.new("RGB", _SIZE, "#10131c")
    draw = ImageDraw.Draw(canvas)
    font, small = ImageFont.truetype(_FONT, 20), ImageFont.truetype(_FONT, 17)

    def place(node: dict) -> tuple[float, float]:
        return tuple(_MARGIN + node[axis] / 100 * (size - 2 * _MARGIN) for axis, size in zip(("x", "y"), _SIZE))

    at = {n["id"]: place(n) for n in maze["nodes"]}
    doors = [d for d in maze["doors"] if d["from_node"] in at and d["to_node"] in at]
    for d in sorted(doors, key=lambda d: d["id"] in route):  # la ruta, encima
        used = d["id"] in route
        draw.line((*at[d["from_node"]], *at[d["to_node"]]), fill="#facc15" if used else "#4b5468", width=7 if used else 3)
    for d in doors:
        (ax, ay), (bx, by) = at[d["from_node"]], at[d["to_node"]]
        spot, text = ((ax + bx) / 2, (ay + by) / 2), str(d["cost"])
        left, top, right, bottom = draw.textbbox(spot, text, font=small, anchor="mm")
        draw.rounded_rectangle((left - 7, top - 5, right + 7, bottom + 5), 8, fill="#1d2231",
                               outline="#facc15" if d["id"] in route else "#4b5468")
        draw.text(spot, text, font=small, anchor="mm", fill="#ffffff")
    for n in maze["nodes"]:
        x, y = at[n["id"]]
        end = n["id"] in (maze["startNodeId"], maze["goalNodeId"])
        radius = 24 if end else 17
        fill = "#facc15" if n["id"] == maze["goalNodeId"] else "#4ade80" if end else _ZONES[min(3, int(n["x"] // 25))]
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=fill, outline="#ffffff", width=3)
        draw.text((x, y + radius + 14), n["label"], font=font, anchor="mm", fill="#ffffff",
                  stroke_width=3, stroke_fill="#10131c")
    out = io.BytesIO()
    canvas.save(out, "PNG", optimize=True)
    return out.getvalue()
