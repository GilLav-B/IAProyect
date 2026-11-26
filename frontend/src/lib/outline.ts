import type { Room, WallId } from "./types";

/** Punto de planta en cm: [x, y]. */
export type P = [number, number];

/**
 * Un muro del cuarto (igual que WallEdge en el motor C# y muro/5 en diseno.pl).
 * interiorLeft: el interior queda a la izquierda al recorrerlo de a a b.
 * points: el muro como polilinea (los arcos en tramos de maximo ARC_STEP_CM cm).
 */
export interface WallEdge {
  id: WallId;
  a: P;
  b: P;
  bulge: number;
  interiorLeft: boolean;
  length: number;
  points: P[];
  /** Punto a la distancia d desde a, medida sobre el muro. */
  pointAt: (d: number) => P;
}

/** [SUPUESTO] tramo maximo al partir un muro curvo, igual que parametro(paso_arco, 10). */
export const ARC_STEP_CM = 10;
const EPS = 1e-6;

export const isFreeform = (r: Room) => (r.outline?.length ?? 0) >= 3;

function straight(id: WallId, a: P, b: P, interiorLeft: boolean): WallEdge {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {
    id, a, b, bulge: 0, interiorLeft, length, points: [a, b],
    pointAt: (d) => [a[0] + (b[0] - a[0]) * (d / length), a[1] + (b[1] - a[1]) * (d / length)],
  };
}

function arc(id: WallEdge["id"], a: P, b: P, s: number): WallEdge {
  const c = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) * (1 / c);
  const uy = (b[1] - a[1]) * (1 / c);
  const [ox, oy] = [uy, -ux]; // hacia afuera
  const [mx, my] = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
  const abs = Math.abs(s);
  const r = (c * c / 4 + abs * abs) / (2 * abs);
  const k = s - Math.sign(s) * r;
  const center: P = [mx + ox * k, my + oy * k];
  const length = r * (4 * Math.atan(2 * abs / c));
  const pointAt = (d: number): P => {
    const al = Math.sign(s) * d / r;
    const vx = a[0] - center[0];
    const vy = a[1] - center[1];
    return [center[0] + (vx * Math.cos(al) - vy * Math.sin(al)), center[1] + (vx * Math.sin(al) + vy * Math.cos(al))];
  };
  const n = Math.max(1, Math.ceil(length / ARC_STEP_CM - 1e-9));
  const points: P[] = [a];
  for (let i = 1; i < n; i++) points.push(pointAt((i * length) / n));
  points.push(b);
  return { id, a, b, bulge: s, interiorLeft: true, length, points, pointAt };
}

/** Muros del cuarto: sur/este/norte/oeste en un rectangulo; m1..mN en planta libre. */
export function edges(r: Room): WallEdge[] {
  if (!isFreeform(r)) {
    const L = r.length;
    const W = r.width;
    return [
      straight("sur", [0, 0], [L, 0], true),
      straight("este", [L, 0], [L, W], true),
      straight("norte", [0, W], [L, W], false),
      straight("oeste", [0, 0], [0, W], false),
    ];
  }
  const v = r.outline!;
  return v.map((p, i) => {
    const q = v[(i + 1) % v.length];
    const id = `m${i + 1}` as WallId;
    return (p.bulge ?? 0) === 0 ? straight(id, [p.x, p.y], [q.x, q.y], true) : arc(id, [p.x, p.y], [q.x, q.y], p.bulge!);
  });
}

export const edge = (r: Room, wall: WallId) => edges(r).find((e) => e.id === wall);

/** Contorno como poligono antihorario (sin repetir el primer punto). */
export function polygon(r: Room): P[] {
  if (!isFreeform(r)) return [[0, 0], [r.length, 0], [r.length, r.width], [0, r.width]];
  return edges(r).flatMap((e) => e.points.slice(0, -1));
}

export function signedArea(p: P[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i];
    const [bx, by] = p[(i + 1) % p.length];
    s += ax * by - bx * ay;
  }
  return s / 2;
}

/** Area del piso en cm2. */
export const floorArea = (r: Room) => (isFreeform(r) ? signedArea(polygon(r)) : r.length * r.width);

/** Normal unitaria hacia dentro del cuarto para el tramo p -> q del muro. */
export function inwardNormal(e: WallEdge, p: P, q: P): P {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const ux = (q[0] - p[0]) / len;
  const uy = (q[1] - p[1]) / len;
  return e.interiorLeft ? [-uy, ux] : [uy, -ux];
}

/**
 * Zona libre pegada al muro entre pos y pos+width, de depth cm hacia dentro (perpendicular a la cuerda).
 * Igual que WallEdge.Zone en el motor y zona_muro/6 en diseno.pl.
 */
export function wallZonePoly(e: WallEdge, pos: number, width: number, depth: number): P[] {
  const p1 = e.pointAt(pos);
  const p2 = e.pointAt(pos + width);
  const [nx, ny] = inwardNormal(e, p1, p2);
  return [p1, p2, [p2[0] + nx * depth, p2[1] + ny * depth], [p1[0] + nx * depth, p1[1] + ny * depth]];
}

// ------------------------------------------------------------- validacion del contorno (misma que RoomRules)

function distToSegment(q: P, a: P, b: P): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const len2 = abx * abx + aby * aby;
  const t = len2 < EPS ? 0 : Math.min(1, Math.max(0, ((q[0] - a[0]) * abx + (q[1] - a[1]) * aby) / len2));
  return Math.hypot(q[0] - (a[0] + abx * t), q[1] - (a[1] + aby * t));
}

function segmentsTouch(a: P, b: P, c: P, d: P): boolean {
  const cross = (o: P, p: P, q: P) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return Math.min(distToSegment(a, c, d), distToSegment(b, c, d), distToSegment(c, a, b), distToSegment(d, a, b)) <= EPS;
}

export function isSimple(p: P[]): boolean {
  const n = p.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsTouch(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return false;
    }
  return true;
}

export function contains(poly: P[], q: P): boolean {
  for (let i = 0; i < poly.length; i++) if (distToSegment(q, poly[i], poly[(i + 1) % poly.length]) <= EPS) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[j];
    if (ay > q[1] !== by > q[1] && q[0] < ((bx - ax) * (q[1] - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** Errores del contorno en espanol (mismos mensajes que RoomRules.ValidateOutline). */
export function outlineErrors(r: Room): string[] {
  const v = r.outline;
  if (!v || v.length === 0) return [];
  if (v.length < 3) return ["El contorno necesita al menos 3 vertices."];
  const errors: string[] = [];
  if (v.length > 64) errors.push("El contorno puede tener maximo 64 vertices.");
  v.forEach((a, i) => {
    const b = v[(i + 1) % v.length];
    const chord = Math.hypot(b.x - a.x, b.y - a.y);
    if (chord < 1) errors.push(`El muro m${i + 1} no tiene largo (dos vertices iguales).`);
    else if (Math.abs(a.bulge ?? 0) * 2 > chord)
      errors.push(`La curva del muro m${i + 1} es demasiado grande: la flecha maxima es la mitad del muro (${(chord / 200).toFixed(2)} m).`);
  });
  if (errors.length) return errors;
  const poly = polygon(r);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  if (!isSimple(poly)) errors.push("El contorno se cruza o se toca a si mismo.");
  else if (signedArea(poly) <= 0) errors.push("Los vertices del contorno deben ir en sentido antihorario (visto desde arriba).");
  else if (Math.round(Math.min(...xs)) !== 0 || Math.round(Math.min(...ys)) !== 0)
    errors.push("El contorno (con sus curvas) debe empezar en x = 0 y y = 0: la esquina suroeste de su caja envolvente.");
  else if (Math.round(Math.max(...xs)) !== r.length || Math.round(Math.max(...ys)) !== r.width)
    errors.push(`El contorno (con sus curvas) debe medir lo mismo que el cuarto: ${(r.length / 100).toFixed(2)} x ${(r.width / 100).toFixed(2)} m.`);
  return errors;
}

/**
 * Ajusta largo y ancho a la caja envolvente del contorno (con curvas) y mueve el contorno para que empiece en (0,0).
 * Lo usa el editor de formas: el usuario dibuja y las medidas se calculan solas.
 */
export function normalizeOutline(r: Room): Room {
  if (!isFreeform(r)) return r;
  const poly = polygon(r);
  const minX = Math.round(Math.min(...poly.map((p) => p[0])));
  const minY = Math.round(Math.min(...poly.map((p) => p[1])));
  const outline = r.outline!.map((v) => ({ ...v, x: v.x - minX, y: v.y - minY }));
  const moved = { ...r, outline };
  const p2 = polygon(moved);
  return {
    ...moved,
    length: Math.round(Math.max(...p2.map((p) => p[0]))),
    width: Math.round(Math.max(...p2.map((p) => p[1]))),
  };
}
