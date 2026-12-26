from pydantic import BaseModel, Field
from typing import List

class MazeNode(BaseModel):
    id: str
    label: str
    x: float
    y: float

class MazeDoor(BaseModel):
    id: str
    from_node: str
    to_node: str
    cost: int = Field(ge=0)
    label: str = ""

class MazeConfig(BaseModel):
    competitionId: str = ""
    nodes: List[MazeNode]
    doors: List[MazeDoor]
    startNodeId: str
    goalNodeId: str
    fogOfWar: bool = False
    # Solo aplica con fogOfWar activo: la meta no se identifica como tal (ni 🏆 ni
    # "esta es la meta") hasta que el equipo se para en ella. Mientras tanto se ve
    # como un nodo de frontera cualquiera.
    hiddenGoal: bool = False
