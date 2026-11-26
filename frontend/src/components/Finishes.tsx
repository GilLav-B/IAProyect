"use client";

import { edges } from "@/lib/outline";
import type { CatalogMaterial, Room, WallId } from "@/lib/types";
import { colorHex, label, WALL_COLORS } from "@/lib/units";
import { FLOORS, WALL_FINISHES } from "./scene/materials";
import styles from "./Editor.module.css";

export type FinishPart = "floor" | "walls" | "ceiling" | "accentWall";
export type FinishValue = { materialId?: string; color?: string; wall?: WallId };

interface Props {
  room: Room;
  materials: CatalogMaterial[];
  disabled: boolean;
  onChange: (part: FinishPart, value: FinishValue | undefined) => void;
}

/** Acabados del cuarto: color de muros, muro de acento (ladrillo, concreto), techo y piso. Se guardan en la habitacion. */
export function Finishes({ room, materials, disabled, onChange }: Props) {
  const s = room.surfaces;
  const wall = s?.walls?.color;
  const floor = s?.floor?.materialId;
  const accent = s?.accentWall;
  const ceiling = s?.ceiling?.materialId;
  // Materiales con textura para muro y techo (ladrillo aparente, concreto aparente)
  const finishMaterials = materials.filter((m) => m.type in WALL_FINISHES && m.id !== "concreto_001");
  const concreteCeiling = materials.find((m) => m.id === "concreto_aparente_001");
  // Muros del cuarto: norte/sur/este/oeste o m1..mN en planta libre
  const wallIds = edges(room).map((e) => e.id);

  return (
    <section className={styles.card}>
      <h3 className={styles.subtitle}>Acabados de la habitacion</h3>
      <dl className={styles.specs}>
        <dt>Muros</dt>
        <dd>
          <div className={styles.swatches}>
            {WALL_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                title={label(c)}
                aria-pressed={wall === c}
                disabled={disabled}
                className={wall === c ? styles.swatchOn : styles.swatch}
                style={{ background: colorHex(c) }}
                onClick={() => onChange("walls", { ...s?.walls, color: c })}
              />
            ))}
          </div>
        </dd>

        <dt>Muro de acento</dt>
        <dd>
          <div className={styles.pills}>
            <button type="button" disabled={disabled} className={!accent ? styles.pillOn : styles.pill} onClick={() => onChange("accentWall", undefined)}>
              Ninguno
            </button>
            {finishMaterials.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                className={accent?.materialId === m.id ? styles.pillOn : styles.pill}
                onClick={() => onChange("accentWall", { wall: accent?.wall ?? wallIds[0], materialId: m.id })}
              >
                {m.name}
              </button>
            ))}
          </div>
          {accent && (
            <div className={styles.pills} style={{ marginTop: 6 }} role="group" aria-label="Pared del muro de acento">
              {wallIds.map((w) => (
                <button
                  key={w}
                  type="button"
                  disabled={disabled}
                  className={accent.wall === w ? styles.pillOn : styles.pill}
                  onClick={() => onChange("accentWall", { ...accent, wall: w })}
                >
                  {label(w)}
                </button>
              ))}
            </div>
          )}
        </dd>

        <dt>Techo</dt>
        <dd>
          <div className={styles.pills}>
            <button type="button" disabled={disabled} className={!ceiling ? styles.pillOn : styles.pill} onClick={() => onChange("ceiling", undefined)}>
              Pintado
            </button>
            {concreteCeiling && (
              <button
                type="button"
                disabled={disabled}
                className={ceiling === concreteCeiling.id ? styles.pillOn : styles.pill}
                onClick={() => onChange("ceiling", { materialId: concreteCeiling.id })}
              >
                {concreteCeiling.name}
              </button>
            )}
          </div>
        </dd>

        <dt>Piso</dt>
        <dd>
          <div className={styles.pills}>
            {materials
              .filter((m) => m.type in FLOORS && m.id !== "concreto_aparente_001")
              .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={disabled}
                  className={floor === m.id ? styles.pillOn : styles.pill}
                  onClick={() => onChange("floor", { materialId: m.id })}
                >
                  {m.name}
                </button>
              ))}
          </div>
        </dd>
      </dl>
      <p className={styles.hint}>Cambia la habitacion: aplica a todas sus versiones de diseno.</p>
    </section>
  );
}
