"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, API_URL } from "@/lib/api";
import type { AiJob, DesignState, DesignSummary, Product } from "@/lib/types";
import { fmtRange, label } from "@/lib/units";
import { PlanDrawing } from "./PlanDrawing";
import styles from "./DesignCard.module.css";

/** Portada: el ultimo render de Blender (exacto) o la ultima imagen con IA del diseno, si hay. */
export function coverOf(jobs: AiJob[]): { url: string; kind: "blender" | "ia" } | null {
  for (const j of jobs) {
    if (j.status !== "completado" || !j.result) continue;
    if (j.type === "blender" && j.result.images?.[0]) return { url: `${API_URL}${j.result.images[0].url}`, kind: "blender" };
    if (j.type === "imagen" && j.result.imageUrl) return { url: `${API_URL}${j.result.imageUrl}`, kind: "ia" };
  }
  return null;
}

interface Props {
  design: DesignSummary;
  products: Map<string, Product>;
  /** Numero de hoja dentro del proyecto (las versiones si son una secuencia). */
  index?: number;
  projectName?: string;
}

/** Tarjeta de un diseno: portada (render o plano), nombre, estado, estilo y costo. */
export function DesignCard({ design, products, index, projectName }: Props) {
  const [state, setState] = useState<DesignState | null>(null);
  const [cover, setCover] = useState<{ url: string; kind: "blender" | "ia" } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.design(design.id).then((s) => !cancelled && setState(s)).catch(() => {});
    api.aiJobs(design.id).then((jobs) => !cancelled && setCover(coverOf(jobs))).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [design.id]);

  const plan = state && products.size > 0 ? <PlanDrawing state={state} products={products} /> : null;

  return (
    <Link href={`/designs/${encodeURIComponent(design.id)}`} className={styles.card}>
      <div className={cover ? styles.coverImage : styles.coverPlan}>
        {cover ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- render servido por la API */}
            <img src={cover.url} alt={`Vista de ${design.name}`} loading="lazy" />
            <span className={styles.coverTag}>{cover.kind === "blender" ? "Render" : "Imagen con IA"}</span>
            {plan && <div className={styles.planInset}>{plan}</div>}
          </>
        ) : (
          plan ?? <div className={styles.planLoading} />
        )}
        {index !== undefined && (
          <span className={styles.number} aria-label={`Version ${index + 1}`}>
            {index + 1}
          </span>
        )}
      </div>
      <div className={styles.body}>
        <div className={styles.head}>
          <strong className={styles.name}>{design.name}</strong>
          <span className={design.valid ? styles.ok : styles.bad}>{design.valid ? "Valido" : "Con conflictos"}</span>
        </div>
        {projectName && <span className={styles.project}>{projectName}</span>}
        <div className={styles.meta}>
          <span className={styles.styleName}>{label(design.style)}</span>
          {state && (
            <span>
              {label(state.room.spaceType).replace(/^./, (c) => c.toUpperCase())}, {(state.room.length / 100).toFixed(2)} × {(state.room.width / 100).toFixed(2)} m
            </span>
          )}
        </div>
        <div className={styles.total}>{fmtRange(design.total)}</div>
      </div>
    </Link>
  );
}
