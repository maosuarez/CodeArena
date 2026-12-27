"""Errores de validación de pydantic, en español y como un solo texto."""

_FIELDS = {
    "password": "La contraseña", "new_password": "La contraseña nueva", "email": "El correo",
    "username": "El nombre de usuario", "teamName": "El nombre del equipo",
    "maxMembers": "El máximo de integrantes", "maxTeamSize": "El tamaño máximo de equipo",
    "cost": "El costo de la puerta", "easy": "El puntaje fácil", "medium": "El puntaje medio",
    "hard": "El puntaje difícil", "duration": "La duración", "title": "El título",
    "freezeMinutes": "El congelamiento del ranking", "orderStep": "La baja por orden",
    "orderFloor": "El mínimo por orden", "failPenalty": "El descuento por fallo",
    "minShare": "El mínimo garantizado",
}


def _describe(error: dict) -> str:
    kind, ctx = error.get("type", ""), error.get("ctx") or {}
    location = [str(part) for part in error.get("loc", []) if part != "body"]
    name = location[-1] if location else ""
    field = _FIELDS.get(name, f"El campo «{name}»" if name else "La petición")
    if name == "email":
        return "El correo no es válido"
    messages = {
        "missing": "es obligatorio",
        "string_too_short": f"debe tener al menos {ctx.get('min_length')} caracteres",
        "string_too_long": f"debe tener como máximo {ctx.get('max_length')} caracteres",
        "greater_than": f"debe ser mayor que {ctx.get('gt')}",
        "greater_than_equal": f"debe ser al menos {ctx.get('ge')}",
        "literal_error": f"debe ser {str(ctx.get('expected')).replace(' or ', ' o ')}",
        "less_than_equal": f"debe ser como máximo {ctx.get('le')}",
    }
    if kind == "value_error":  # validadores propios: ya escriben en español
        return str(ctx.get("error") or error.get("msg", "")).removeprefix("Value error, ")
    return f"{field} {messages.get(kind, 'no es válido')}"


def spanish_detail(errors: list[dict]) -> str:
    return ". ".join(dict.fromkeys(_describe(e) for e in errors)) or "La petición no es válida"
