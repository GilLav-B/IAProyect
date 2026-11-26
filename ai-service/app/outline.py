"""
Contorno del cuarto (planta libre) en Python, igual que RoomOutline del motor C# y muro/5 en diseno.pl.

Sin dependencias: lo usan las exportaciones (plano SVG/PDF) y el script de Blender (que lo carga por ruta).
Sin outline el cuarto es el rectangulo length x width con muros sur, este, norte y oeste.
Con outline: muros m1..mN; el muro mK va del vertice K al siguiente; bulge = flecha del arco en cm
(0 recto, > 0 hacia afuera). Los arcos se parten en tramos iguales de maximo ARC_STEP_CM cm.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

ARC_STEP_CM = 10  # [SUPUESTO] igual que parametro(paso_arco, 10)

Pt = tuple[float, float]


@dataclass
class WallEdge:
    id: str
    a: Pt
    b: Pt
    bulge: int = 0
    interior_left: bool = True
    length: float = 0.0
    center: Pt = (0.0, 0.0)
    radius: float = 0.0
    points: list[Pt] = field(default_factory=list)

    def point_at(self, d: float) -> Pt:
        """Punto a la distancia d desde a, medida sobre el muro."""
        if self.bulge == 0:
            t = d / self.length
            return (self.a[0] + (self.b[0] - self.a[0]) * t, self.a[1] + (self.b[1] - self.a[1]) * t)
        al = math.copysign(1, self.bulge) * d / self.radius
        vx, vy = self.a[0] - self.center[0], self.a[1] - self.center[1]
        return (self.center[0] + (vx * math.cos(al) - vy * math.sin(al)),
                self.center[1] + (vx * math.sin(al) + vy * math.cos(al)))

    def path(self, a: float, b: float, step: float = 8) -> list[Pt]:
        """Tramo del muro entre las distancias a y b (sigue la curva)."""
        n = 1 if self.bulge == 0 else max(2, math.ceil((b - a) / step))
        return [self.point_at(a + (b - a) * i / n) for i in range(n + 1)]


def inward_normal(e: WallEdge, p: Pt, q: Pt) -> Pt:
    length = math.hypot(q[0] - p[0], q[1] - p[1])
    ux, uy = (q[0] - p[0]) / length, (q[1] - p[1]) / length
    return (-uy, ux) if e.interior_left else (uy, -ux)


def _straight(wid: str, a: Pt, b: Pt, interior_left: bool) -> WallEdge:
    return WallEdge(wid, a, b, 0, interior_left, math.hypot(b[0] - a[0], b[1] - a[1]), points=[a, b])


def _arc(wid: str, a: Pt, b: Pt, s: int) -> WallEdge:
    c = math.hypot(b[0] - a[0], b[1] - a[1])
    ux, uy = (b[0] - a[0]) * (1 / c), (b[1] - a[1]) * (1 / c)
    ox, oy = uy, -ux
    mx, my = (a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5
    ab = abs(s)
    r = (c * c / 4 + ab * ab) / (2 * ab)
    k = s - math.copysign(1, s) * r
    e = WallEdge(wid, a, b, s, True, r * (4 * math.atan(2 * ab / c)), (mx + ox * k, my + oy * k), r)
    n = max(1, math.ceil(e.length / ARC_STEP_CM - 1e-9))
    e.points = [a] + [e.point_at(i * e.length / n) for i in range(1, n)] + [b]
    return e


def is_freeform(room: dict) -> bool:
    return len(room.get("outline") or []) >= 3


def edges(room: dict) -> list[WallEdge]:
    if not is_freeform(room):
        L, W = room["length"], room["width"]
        return [_straight("sur", (0, 0), (L, 0), True), _straight("este", (L, 0), (L, W), True),
                _straight("norte", (0, W), (L, W), False), _straight("oeste", (0, 0), (0, W), False)]
    v = room["outline"]
    out = []
    for i, p in enumerate(v):
        q = v[(i + 1) % len(v)]
        a, b, s = (p["x"], p["y"]), (q["x"], q["y"]), p.get("bulge") or 0
        out.append(_straight(f"m{i + 1}", a, b, True) if s == 0 else _arc(f"m{i + 1}", a, b, s))
    return out


def edge(room: dict, wall: str) -> WallEdge | None:
    return next((e for e in edges(room) if e.id == wall), None)


def polygon(room: dict) -> list[Pt]:
    """Contorno antihorario sin repetir el primer punto."""
    if not is_freeform(room):
        L, W = room["length"], room["width"]
        return [(0, 0), (L, 0), (L, W), (0, W)]
    return [p for e in edges(room) for p in e.points[:-1]]


def floor_area_cm2(room: dict) -> float:
    if not is_freeform(room):
        return room["length"] * room["width"]
    p = polygon(room)
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2


def wall_zone(e: WallEdge, pos: float, width: float, depth: float) -> list[Pt]:
    """Zona libre pegada al muro (perpendicular a la cuerda), igual que zona_muro/6."""
    p1, p2 = e.point_at(pos), e.point_at(pos + width)
    nx, ny = inward_normal(e, p1, p2)
    return [p1, p2, (p2[0] + nx * depth, p2[1] + ny * depth), (p1[0] + nx * depth, p1[1] + ny * depth)]
