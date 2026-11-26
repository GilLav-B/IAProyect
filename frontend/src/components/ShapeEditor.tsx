"use client";

import { edges, isFreeform, normalizeOutline } from "@/lib/outline";
import type { OutlineVertex, Room, WallId } from "@/lib/types";
import styles from "./NewProject.module.css";

const toM = (cm: number) => (cm / 100).toFixed(2);
const toCm = (m: string) => Math.round(Number(m) * 100);

/** Campo numerico en metros que guarda cm enteros. */
export function Meters({ value, onChange, min, max, step = 0.01, label }: { value: number; onChange: (cm: number) => void; min?: number; max?: number; step?: number; label?: string }) {
  return (
    <span className={styles.meters}>
      <input type="number" step={step} min={min} max={max} value={toM(value)} aria-label={label} onChange={(e) => onChange(toCm(e.target.value))} />
      <span>m</span>
    </span>
  );
}

/** Muros del cuarto para un select: id, largo y si es curvo. */
export const wallOptions = (room: Room) =>
  edges(room).map((e) => ({ id: e.id, text: `${e.id} · ${(e.length / 100).toFixed(2)} m${e.bulge ? " (curvo)" : ""}` }));

/**
 * Contorno de planta libre: una fila por vertice (x, y y la curva del muro que sale de el).
 * Al cambiar algo, largo y ancho se recalculan (caja envolvente con curvas) y el contorno se mueve a (0,0).
 */
export function OutlineEditor({ room, onChange }: { room: Room; onChange: (room: Room) => void }) {
  const outline = room.outline ?? [];
  const set = (next: OutlineVertex[]) => onChange(normalizeOutline({ ...room, outline: next }));
  const setVertex = (i: number, patch: Partial<OutlineVertex>) => set(outline.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  if (!isFreeform(room)) return null;
  return (
    <>
      {outline.map((v, i) => (
        <div key={i} className={styles.opening}>
          <code>{i + 1}</code>
          <label>
            x <Meters value={v.x} label={`x del vertice ${i + 1}`} onChange={(x) => setVertex(i, { x })} />
          </label>
          <label>
            y <Meters value={v.y} label={`y del vertice ${i + 1}`} onChange={(y) => setVertex(i, { y })} />
          </label>
          <label title="Flecha del arco del muro que sale de este vertice: 0 = recto, positivo = hacia afuera, negativo = hacia adentro">
            curva m{i + 1} <Meters value={v.bulge ?? 0} label={`curva del muro m${i + 1}`} onChange={(bulge) => setVertex(i, { bulge })} />
          </label>
          <button type="button" className={styles.remove} disabled={outline.length <= 3} onClick={() => set(outline.filter((_, j) => j !== i))}>
            Quitar
          </button>
        </div>
      ))}
      <button
        type="button"
        className={styles.add}
        onClick={() => {
          const a = outline[outline.length - 1];
          const b = outline[0];
          set([...outline, { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) }]);
        }}
      >
        + Vertice
      </button>
      <p className={styles.hint}>El muro mK va del vertice K al siguiente. &quot;curva&quot; es la flecha del arco (0 = recto, positivo = hacia afuera).</p>
    </>
  );
}

/** Puertas y ventanas: en que muro, a cuanto de su inicio y de que ancho. */
export function OpeningsEditor({ room, onChange }: { room: Room; onChange: (room: Room) => void }) {
  const walls = wallOptions(room);
  const select = (value: WallId, set: (w: WallId) => void) => (
    <select value={value} onChange={(e) => set(e.target.value as WallId)}>
      {walls.map((w) => (
        <option key={w.id} value={w.id}>
          {w.text}
        </option>
      ))}
      {!walls.some((w) => w.id === value) && <option value={value}>{value} (no existe)</option>}
    </select>
  );
  return (
    <>
      {room.doors.map((d, i) => (
        <div key={d.id} className={styles.opening}>
          <code>{d.id}</code> puerta
          {select(d.wall, (wall) => onChange({ ...room, doors: room.doors.map((x, j) => (j === i ? { ...x, wall } : x)) }))}
          <label>
            desde <Meters value={d.position} onChange={(position) => onChange({ ...room, doors: room.doors.map((x, j) => (j === i ? { ...x, position } : x)) })} />
          </label>
          <label>
            ancho <Meters value={d.width} onChange={(width) => onChange({ ...room, doors: room.doors.map((x, j) => (j === i ? { ...x, width } : x)) })} />
          </label>
          <button type="button" className={styles.remove} onClick={() => onChange({ ...room, doors: room.doors.filter((_, j) => j !== i) })}>
            Quitar
          </button>
        </div>
      ))}
      {room.windows.map((w, i) => (
        <div key={w.id} className={styles.opening}>
          <code>{w.id}</code> ventana
          {select(w.wall, (wall) => onChange({ ...room, windows: room.windows.map((x, j) => (j === i ? { ...x, wall } : x)) }))}
          <label>
            desde <Meters value={w.position} onChange={(position) => onChange({ ...room, windows: room.windows.map((x, j) => (j === i ? { ...x, position } : x)) })} />
          </label>
          <label>
            ancho <Meters value={w.width} onChange={(width) => onChange({ ...room, windows: room.windows.map((x, j) => (j === i ? { ...x, width } : x)) })} />
          </label>
          <button type="button" className={styles.remove} onClick={() => onChange({ ...room, windows: room.windows.filter((_, j) => j !== i) })}>
            Quitar
          </button>
        </div>
      ))}
      <p className={styles.hint}>&quot;desde&quot; = distancia desde el vertice donde empieza el muro, medida sobre el muro (aunque sea curvo).</p>
    </>
  );
}
