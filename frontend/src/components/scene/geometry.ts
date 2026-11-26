import { edge, wallZonePoly, type P } from "@/lib/outline";
import type { Door, Room, Stair, Wall, WallId, Window } from "@/lib/types";

/** Rectangulo en planta en cm; (x1,y1) = esquina suroeste. */
export interface PlanRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Zona libre pegada a una pared (zona_pared/6 en diseno.pl). */
export function wallZone(room: Room, wall: Wall, position: number, width: number, depth: number): PlanRect {
  switch (wall) {
    case "sur":
      return { x1: position, y1: 0, x2: position + width, y2: depth };
    case "norte":
      return { x1: position, y1: room.width - depth, x2: position + width, y2: room.width };
    case "oeste":
      return { x1: 0, y1: position, x2: depth, y2: position + width };
    case "este":
      return { x1: room.length - depth, y1: position, x2: room.length, y2: position + width };
  }
}

/** Rectangulo de planta como poligono (antihorario). */
export const rectPoly = (r: PlanRect): P[] => [[r.x1, r.y1], [r.x2, r.y1], [r.x2, r.y2], [r.x1, r.y2]];

/** Zona libre de cualquier muro como poligono: rectangulo en norte/sur/este/oeste, girada en los muros mK. */
export function wallZoneShape(room: Room, wall: WallId, position: number, width: number, depth: number): P[] {
  if (wall === "sur" || wall === "norte" || wall === "este" || wall === "oeste") return rectPoly(wallZone(room, wall, position, width, depth));
  const e = edge(room, wall);
  return e ? wallZonePoly(e, position, width, depth) : [];
}

/** La puerta necesita tanto espacio libre como su ancho (zona_puerta/3). */
export const doorZone = (room: Room, d: Door) => wallZoneShape(room, d.wall, d.position, d.width, d.width);

/** [SUPUESTO] 40 cm libres frente a la ventana, igual que parametro(acceso_ventana, 40). */
export const WINDOW_ACCESS_CM = 40;
export const windowZone = (room: Room, w: Window) => wallZoneShape(room, w.wall, w.position, w.width, WINDOW_ACCESS_CM);

/** [SUPUESTO] 90 cm libres al pie de la escalera, igual que parametro(acceso_escalera, 90). */
export const STAIR_ACCESS_CM = 90;
export const stairRect = (s: Stair): PlanRect => ({ x1: s.x, y1: s.y, x2: s.x + s.width, y2: s.y + s.depth });
/** Franja libre al pie (zona_escalera/3): del lado contrario a donde sube. */
export function stairFootZone(s: Stair): PlanRect {
  const a = STAIR_ACCESS_CM;
  switch (s.ascends) {
    case "norte":
      return { x1: s.x, y1: s.y - a, x2: s.x + s.width, y2: s.y };
    case "sur":
      return { x1: s.x, y1: s.y + s.depth, x2: s.x + s.width, y2: s.y + s.depth + a };
    case "este":
      return { x1: s.x - a, y1: s.y, x2: s.x, y2: s.y + s.depth };
    case "oeste":
      return { x1: s.x + s.width, y1: s.y, x2: s.x + s.width + a, y2: s.y + s.depth };
  }
}

/** Centro de un rectangulo de planta en coordenadas de escena (m): X = x, Z = -y. */
export const planCenter = (r: PlanRect): [number, number] => [(r.x1 + r.x2) / 200, -(r.y1 + r.y2) / 200];
