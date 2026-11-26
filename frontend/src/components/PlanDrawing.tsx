import { edges, inwardNormal, polygon, type P, type WallEdge } from "@/lib/outline";
import type { DesignState, PlacedObject, Product } from "@/lib/types";
import { rotatedDims } from "@/lib/units";
import styles from "./PlanDrawing.module.css";

interface Props {
  state: DesignState;
  products: Map<string, Product>;
  /** thumb = miniatura de las tarjetas; hero = plano grande con cotas y trazo animado. */
  variant?: "thumb" | "hero";
  className?: string;
}

const WALL = 12; // grosor del muro en el dibujo (cm)
/** Categorias que van colgadas o encima de otro mueble: se dibujan como linea, no como huella. */
const THIN = new Set(["televisor", "cuadro"]);

/** Rectangulo girado del mueble en cm (antihorario; rotacion 0 = el frente mira al sur). Igual que el motor. */
function footprint(o: PlacedObject, p: Product): [number, number][] {
  const w = p.dimensions.width;
  const d = p.dimensions.depth;
  const r = (o.rotation * Math.PI) / 180;
  const [a, b] = rotatedDims(o.rotation, w, d);
  const cx = o.position.x + a / 2;
  const cy = o.position.y + b / 2;
  const local: [number, number][] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  return local.map(([x, y]) => [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)]);
}

/** Tramo del muro entre las distancias a y b (sigue la curva si el muro es curvo). */
function wallPath(e: WallEdge, a: number, b: number): P[] {
  const n = e.bulge === 0 ? 1 : Math.max(2, Math.ceil((b - a) / 8));
  return Array.from({ length: n + 1 }, (_, i) => e.pointAt(a + ((b - a) * i) / n));
}

/**
 * Plano de planta del diseno, dibujado con sus datos reales (no es una imagen): muros, puertas con su giro,
 * ventanas y la huella de cada mueble con una marca en el frente.
 */
export function PlanDrawing({ state, products, variant = "thumb", className }: Props) {
  const { room } = state;
  const L = room.length;
  const W = room.width;
  const hero = variant === "hero";
  const pad = hero ? 70 : 20;
  const Y = (y: number) => W - y; // el plano crece hacia el norte; el SVG hacia abajo
  const pts = (list: [number, number][]) => list.map(([x, y]) => `${x.toFixed(1)},${Y(y).toFixed(1)}`).join(" ");

  const walls = edges(room);
  const wallOf = (id: string) => walls.find((e) => e.id === id);
  const outline = polygon(room);

  const objects = [...state.objects].sort((a, b) => {
    const rank = (o: PlacedObject) => (products.get(o.catalogId)?.category === "alfombra" ? 0 : THIN.has(products.get(o.catalogId)?.category ?? "") ? 2 : 1);
    return rank(a) - rank(b);
  });

  return (
    <svg
      className={`${styles.plan} ${hero ? styles.hero : styles.thumb} ${className ?? ""}`}
      viewBox={`${-pad} ${-pad} ${L + pad * 2} ${W + pad * 2}`}
      role="img"
      aria-label={`Plano de ${room.name}: ${(L / 100).toFixed(2)} por ${(W / 100).toFixed(2)} metros, ${state.objects.length} muebles`}
    >
      {/* Muros (trazo grueso por fuera) y piso con la forma real del cuarto: rectangulo, L, curvas... */}
      <polygon points={pts(outline)} className={styles.walls} strokeWidth={WALL * 2} strokeLinejoin="round" pathLength={1} />
      <polygon points={pts(outline)} className={styles.floor} />

      {/* Puertas: hueco en el muro, hoja abierta y arco de giro */}
      {room.doors.map((d) => {
        const e = wallOf(d.wall);
        if (!e) return null;
        const h = e.pointAt(d.position);
        const end = e.pointAt(d.position + d.width);
        const [nx, ny] = inwardNormal(e, h, end);
        const r = Math.hypot(end[0] - h[0], end[1] - h[1]);
        const ux = (end[0] - h[0]) / r;
        const uy = (end[1] - h[1]) / r;
        const arc = Array.from({ length: 17 }, (_, i) => {
          const k = (i * Math.PI) / 2 / 16;
          return [h[0] + r * (ux * Math.cos(k) + nx * Math.sin(k)), h[1] + r * (uy * Math.cos(k) + ny * Math.sin(k))] as [number, number];
        });
        return (
          <g key={d.id}>
            <polyline points={pts(wallPath(e, d.position, d.position + d.width))} className={styles.gap} strokeWidth={WALL * 2 + 2} fill="none" />
            <line x1={h[0]} y1={Y(h[1])} x2={h[0] + nx * r} y2={Y(h[1] + ny * r)} className={styles.door} />
            <polyline points={pts(arc)} className={styles.swing} />
          </g>
        );
      })}

      {/* Ventanas: linea dentro del muro (sigue la curva) */}
      {room.windows.map((w) => {
        const e = wallOf(w.wall);
        if (!e) return null;
        const path = pts(wallPath(e, w.position, w.position + w.width));
        return (
          <g key={w.id}>
            <polyline points={path} className={styles.gap} strokeWidth={WALL * 2 + 2} fill="none" />
            <polyline points={path} className={styles.window} strokeWidth={WALL} fill="none" />
          </g>
        );
      })}

      {/* Escaleras: contorno, linea de cada peldano y flecha hacia donde suben (como en un plano) */}
      {(room.stairs ?? []).map((s) => {
        const alongX = s.ascends === "este" || s.ascends === "oeste";
        const run = alongX ? s.width : s.depth;
        const steps = Math.max(3, Math.round(run / 25));
        const lines = Array.from({ length: steps - 1 }, (_, i) => {
          const k = ((i + 1) * run) / steps;
          return alongX
            ? { x1: s.x + k, y1: s.y, x2: s.x + k, y2: s.y + s.depth }
            : { x1: s.x, y1: s.y + k, x2: s.x + s.width, y2: s.y + k };
        });
        const cx = s.x + s.width / 2;
        const cy = s.y + s.depth / 2;
        // flecha del pie a lo alto
        const [ax, ay, bx, by] =
          s.ascends === "norte" ? [cx, s.y + 15, cx, s.y + s.depth - 15]
          : s.ascends === "sur" ? [cx, s.y + s.depth - 15, cx, s.y + 15]
          : s.ascends === "este" ? [s.x + 15, cy, s.x + s.width - 15, cy]
          : [s.x + s.width - 15, cy, s.x + 15, cy];
        const ang = Math.atan2(Y(by) - Y(ay), bx - ax);
        const head = 14;
        return (
          <g key={s.id}>
            <rect x={s.x} y={Y(s.y + s.depth)} width={s.width} height={s.depth} className={styles.stair} />
            {lines.map((l, i) => (
              <line key={i} x1={l.x1} y1={Y(l.y1)} x2={l.x2} y2={Y(l.y2)} className={styles.tread} />
            ))}
            <line x1={ax} y1={Y(ay)} x2={bx} y2={Y(by)} className={styles.arrow} />
            <polyline
              points={`${bx - head * Math.cos(ang - 0.45)},${Y(by) - head * Math.sin(ang - 0.45)} ${bx},${Y(by)} ${bx - head * Math.cos(ang + 0.45)},${Y(by) - head * Math.sin(ang + 0.45)}`}
              className={styles.arrow}
            />
          </g>
        );
      })}

      {/* Muebles: huella real y marca del frente */}
      {objects.map((o, i) => {
        const p = products.get(o.catalogId);
        if (!p) return null;
        const f = footprint(o, p);
        const cat = p.category;
        const kind = cat === "alfombra" ? styles.rug : THIN.has(cat) ? styles.thin : cat === "planta" ? styles.plant : styles.piece;
        return (
          <g key={o.instanceId} className={styles.object} style={hero ? { animationDelay: `${0.5 + i * 0.08}s` } : undefined}>
            <polygon points={pts(f)} className={kind} pathLength={1} />
            {!THIN.has(cat) && cat !== "alfombra" && <line x1={f[0][0]} y1={Y(f[0][1])} x2={f[1][0]} y2={Y(f[1][1])} className={styles.front} />}
          </g>
        );
      })}

      {/* Cotas generales (solo en el plano grande) */}
      {hero && (
        <g className={styles.dims}>
          <line x1={0} y1={W + 40} x2={L} y2={W + 40} />
          <line x1={0} y1={W + 30} x2={0} y2={W + 50} />
          <line x1={L} y1={W + 30} x2={L} y2={W + 50} />
          <text x={L / 2} y={W + 62} textAnchor="middle">
            {(L / 100).toFixed(2)} m
          </text>
          <line x1={-40} y1={0} x2={-40} y2={W} />
          <line x1={-50} y1={0} x2={-30} y2={0} />
          <line x1={-50} y1={W} x2={-30} y2={W} />
          <text x={-52} y={W / 2} textAnchor="middle" transform={`rotate(-90 -52 ${W / 2})`}>
            {(W / 100).toFixed(2)} m
          </text>
        </g>
      )}
    </svg>
  );
}
