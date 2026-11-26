"use client";

import { useEffect, useRef, useState } from "react";
import type { CatalogMaterial } from "@/lib/types";
import styles from "./ImageEditor.module.css";

interface Stroke {
  size: number;
  points: [number, number][];
}

interface Props {
  /** URL de la imagen a editar (render generado). */
  src: string;
  materials: CatalogMaterial[];
  busy: boolean;
  onCancel: () => void;
  /** mask: PNG del tamano de la imagen; lo transparente es la zona que la IA puede cambiar. */
  onSubmit: (edit: { mask: string; instruction: string; materialId?: string }) => void;
}

/**
 * Editar sobre la imagen: pintas con el pincel la zona a cambiar y escribes que cambiar (o eliges un material).
 * La IA cambia solo lo pintado; el resto de la imagen se queda igual.
 */
export function ImageEditor({ src, materials, busy, onCancel, onSubmit }: Props) {
  const img = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [brush, setBrush] = useState(70);
  const [instruction, setInstruction] = useState("");
  const [materialId, setMaterialId] = useState<string | undefined>();
  const drawing = useRef<Stroke | null>(null);

  // Escala de la imagen mostrada a su tamano real (las coordenadas se guardan en pixeles reales)
  const scale = () => {
    const el = canvas.current;
    return el && natural ? natural.w / el.getBoundingClientRect().width : 1;
  };

  // Dibuja la zona pintada encima de la imagen (laton translucido)
  useEffect(() => {
    const el = canvas.current;
    if (!el || !natural) return;
    el.width = natural.w;
    el.height = natural.h;
    const ctx = el.getContext("2d")!;
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.strokeStyle = "rgba(201, 164, 90, 0.55)";
    ctx.fillStyle = "rgba(201, 164, 90, 0.55)";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of strokes) paint(ctx, s);
  }, [strokes, natural]);

  const point = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    const k = scale();
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };

  const down = (e: React.PointerEvent) => {
    canvas.current?.setPointerCapture(e.pointerId);
    drawing.current = { size: brush, points: [point(e)] };
    setStrokes((s) => [...s, drawing.current!]);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    drawing.current.points.push(point(e));
    setStrokes((s) => [...s.slice(0, -1), { ...drawing.current! }]);
  };
  const up = () => {
    drawing.current = null;
  };

  const submit = () => {
    if (!natural) return;
    // Mascara para OpenAI: opaca en todo, transparente donde se pinto
    const m = document.createElement("canvas");
    m.width = natural.w;
    m.height = natural.h;
    const ctx = m.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, m.width, m.height);
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of strokes) paint(ctx, s);
    onSubmit({ mask: m.toDataURL("image/png"), instruction: instruction.trim(), materialId });
  };

  const ready = strokes.length > 0 && (instruction.trim().length >= 3 || !!materialId) && !busy;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Editar zona de la imagen">
      <div className={styles.panel}>
        <div className={styles.stage}>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen servida por la API */}
          <img ref={img} src={src} alt="Imagen a editar" onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
          <canvas ref={canvas} className={styles.canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Pinta la zona a cambiar" />
        </div>
        <div className={styles.side}>
          <h4>Editar una zona</h4>
          <p className={styles.hint}>Pinta lo que quieres cambiar. La IA solo toca lo pintado; el resto de la imagen se queda igual.</p>
          <label className={styles.field}>
            Pincel
            <input type="range" min={20} max={200} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
          </label>
          <div className={styles.row}>
            <button type="button" className={styles.secondary} disabled={strokes.length === 0} onClick={() => setStrokes((s) => s.slice(0, -1))}>
              Deshacer
            </button>
            <button type="button" className={styles.secondary} disabled={strokes.length === 0} onClick={() => setStrokes([])}>
              Borrar zona
            </button>
          </div>
          <label className={styles.field}>
            Qué cambiar
            <textarea
              value={instruction}
              maxLength={300}
              placeholder="Ej. 'el sofá en lino gris claro', 'cortinas de lino hasta el piso', 'quita el cuadro'"
              onChange={(e) => setInstruction(e.target.value)}
            />
          </label>
          {materials.length > 0 && (
            <div className={styles.field} role="group" aria-label="Material del catálogo">
              Material (opcional)
              <div className={styles.pills}>
                {materials.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={materialId === m.id}
                    className={materialId === m.id ? styles.pillOn : styles.pill}
                    onClick={() => setMaterialId(materialId === m.id ? undefined : m.id)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className={styles.row}>
            <button type="button" className={styles.primary} disabled={!ready} onClick={submit}>
              {busy ? "Editando…" : "Aplicar edición"}
            </button>
            <button type="button" className={styles.secondary} onClick={onCancel}>
              Cancelar
            </button>
          </div>
          <p className={styles.hint}>{strokes.length === 0 ? "Primero pinta la zona." : "Genera 1 imagen con IA (cuesta como un render)."}</p>
        </div>
      </div>
    </div>
  );
}

function paint(ctx: CanvasRenderingContext2D, s: Stroke) {
  ctx.lineWidth = s.size;
  if (s.points.length === 1) {
    const [x, y] = s.points[0];
    ctx.beginPath();
    ctx.arc(x, y, s.size / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  s.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}
