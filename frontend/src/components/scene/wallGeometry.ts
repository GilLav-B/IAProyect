import { BufferGeometry, Float32BufferAttribute, Shape, ShapeGeometry } from "three";
import { edges, inwardNormal, polygon, type P, type WallEdge } from "@/lib/outline";
import type { Room, WallId } from "@/lib/types";

const cm = (v: number) => v / 100;

/** Normal hacia dentro en cada vertice de la polilinea (promedio de los tramos vecinos). */
function vertexNormals(e: WallEdge): P[] {
  const pts = e.points;
  const seg = pts.slice(0, -1).map((p, i) => inwardNormal(e, p, pts[i + 1]));
  return pts.map((_, i) => {
    const a = seg[Math.max(0, i - 1)];
    const b = seg[Math.min(seg.length - 1, i)];
    const x = a[0] + b[0];
    const y = a[1] + b[1];
    const len = Math.hypot(x, y) || 1;
    return [x / len, y / len];
  });
}

/**
 * Cara interior de un muro (recto o curvo) como franja vertical de y0 a y1 (m), separada "offset" m hacia dentro.
 * UV de 0 a 1 a lo largo y a lo alto (la textura se repite con FinishMaterial segun el largo real).
 * Los triangulos miran hacia dentro del cuarto (con FrontSide, el muro cercano a la camara no se dibuja).
 */
export function wallStrip(e: WallEdge, y0: number, y1: number, offset = 0): BufferGeometry {
  const pts = e.points;
  const normals = vertexNormals(e);
  const pos: number[] = [];
  const uv: number[] = [];
  let acc = 0;
  pts.forEach((p, i) => {
    if (i > 0) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const x = cm(p[0]) + normals[i][0] * offset;
    const z = -(cm(p[1]) + normals[i][1] * offset);
    pos.push(x, y0, z, x, y1, z);
    const u = e.length > 0 ? acc / e.length : 0;
    uv.push(u, 0, u, 1);
  });
  const index: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const b0 = 2 * i;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    // up x d apunta hacia (dz, 0, -dx): si coincide con la normal hacia dentro, ese orden mira hacia dentro
    const dx = pos[3 * b1] - pos[3 * b0];
    const dz = pos[3 * b1 + 2] - pos[3 * b0 + 2];
    const [nx, ny] = inwardNormal(e, pts[i], pts[i + 1]);
    const facesIn = dz * nx + -dx * -ny > 0;
    if (facesIn) index.push(b0, t1, b1, b0, t0, t1);
    else index.push(b0, b1, t1, b0, t1, t0);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Canto superior del muro (visto desde arriba marca la planta): franja horizontal hacia afuera. */
export function wallCap(e: WallEdge, y: number, width: number): BufferGeometry {
  const normals = vertexNormals(e);
  const pos: number[] = [];
  e.points.forEach((p, i) => {
    const x = cm(p[0]);
    const z = -cm(p[1]);
    pos.push(x, y, z, x - normals[i][0] * width, y, z + normals[i][1] * width);
  });
  const index: number[] = [];
  for (let i = 0; i < e.points.length - 1; i++) {
    const a = 2 * i;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * Poligono de planta (cm) como ShapeGeometry en metros, en el plano XY con y = norte.
 * Con rotation-x = -PI/2 queda en el piso (X = x, Z = -y). UV en metros.
 * flipY: para el techo (rotation-x = +PI/2 con y invertida para que mire hacia abajo).
 */
export function planShape(points: P[], flipY = false): ShapeGeometry {
  const s = new Shape();
  points.forEach(([x, y], i) => (i === 0 ? s.moveTo(cm(x), flipY ? -cm(y) : cm(y)) : s.lineTo(cm(x), flipY ? -cm(y) : cm(y))));
  s.closePath();
  return new ShapeGeometry(s);
}

export const floorShape = (room: Room) => planShape(polygon(room));
export const ceilingShape = (room: Room) => planShape(polygon(room), true);

/**
 * Donde va una pieza pegada al muro (puerta o ventana) entre pos y pos+width:
 * posicion (m, escena) y giro para que su cara (+Z local) mire hacia dentro.
 */
export function onWallFrame(room: Room, wall: WallId, pos: number, width: number) {
  const e = edges(room).find((x) => x.id === wall);
  if (!e) return null;
  const p1 = e.pointAt(pos);
  const p2 = e.pointAt(pos + width);
  const mid = e.pointAt(pos + width / 2);
  const [nx, ny] = inwardNormal(e, p1, p2);
  const chordMid: P = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
  // En un muro curvo se usa el punto que quede mas hacia dentro (la pieza plana no se esconde tras el arco)
  const proj = (p: P) => p[0] * nx + p[1] * ny;
  const at = proj(chordMid) > proj(mid) ? chordMid : mid;
  return {
    position: [cm(at[0]), 0, -cm(at[1])] as [number, number, number],
    rotY: Math.atan2(nx, -ny),
    chord: cm(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])),
    normal: [nx, ny] as P,
    center: at,
  };
}
