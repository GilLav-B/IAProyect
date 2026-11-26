"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { gsap } from "gsap";
import { api, ApiError, API_URL } from "@/lib/api";
import type { AiJob, QualityReport } from "@/lib/types";
import styles from "./QualityPanel.module.css";

const STATUS_TEXT: Record<string, string> = { bien: "Bien", mejorable: "Mejorable", mal: "Por corregir" };

/** Enfoques de las 3 distribuciones que propone la IA (misma habitacion, otra idea). */
const APPROACHES = [
  { id: "conversacion", title: "Conversación", note: "Distribucion para conversar: asientos enfrentados alrededor de la mesa de centro, punto focal compartido." },
  { id: "entretenimiento", title: "Entretenimiento", note: "Distribucion centrada en la TV: todos los asientos la miran a la distancia ideal, sin reflejos de la ventana." },
  { id: "amplitud", title: "Amplitud", note: "Distribucion con mucho espacio libre: pocos muebles, pasos de 90 cm o mas y el centro despejado." },
];

function errorText(e: unknown) {
  if (e instanceof ApiError) return typeof e.body === "string" ? e.body : `La API respondio ${e.status}`;
  if (e instanceof TypeError) return `No se pudo conectar con la API en ${API_URL}.`;
  return String(e);
}

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const canHover = () => typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/**
 * Medidor de calidad (interaccion firma): el anillo se dibuja y el numero cuenta hasta la calificacion.
 * Las reglas entran una tras otra una sola vez; al pasar el mouse (o el foco) por una regla, sus muebles se iluminan en 3D.
 */
function Gauge({ score, verdict }: { score: number; verdict: string }) {
  const ring = useRef<SVGCircleElement>(null);
  const number = useRef<HTMLSpanElement>(null);
  const R = 52;
  const C = 2 * Math.PI * R;
  useLayoutEffect(() => {
    if (!ring.current || !number.current) return;
    const target = C * (1 - score / 100);
    if (reduceMotion()) {
      ring.current.style.strokeDashoffset = String(target);
      number.current.textContent = String(score);
      return;
    }
    const ctx = gsap.context(() => {
      const counter = { v: 0 };
      gsap.fromTo(ring.current, { strokeDashoffset: C }, { strokeDashoffset: target, duration: 1.2, ease: "power3.out" });
      gsap.to(counter, {
        v: score,
        duration: 1.2,
        ease: "power3.out",
        onUpdate: () => {
          if (number.current) number.current.textContent = String(Math.round(counter.v));
        },
      });
    });
    return () => ctx.revert();
  }, [score, C]);
  const tone = score >= 85 ? styles.toneGood : score >= 65 ? styles.toneOk : styles.toneBad;
  return (
    <div className={styles.gauge} role="img" aria-label={`Calidad del diseno: ${score} de 100. ${verdict}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={R} className={styles.track} />
        <circle ref={ring} cx="60" cy="60" r={R} className={`${styles.value} ${tone}`} strokeDasharray={C} strokeDashoffset={C} transform="rotate(-90 60 60)" />
      </svg>
      <div className={styles.gaugeText}>
        <span ref={number} className={styles.score}>
          {score}
        </span>
        <span className={styles.outOf}>de 100</span>
      </div>
    </div>
  );
}

/** Tarjeta que se inclina con el mouse (solo con mouse fino y sin "reducir movimiento"). */
function TiltCard({ children, className }: { children: React.ReactNode; className: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || !canHover() || reduceMotion()) return;
    const rx = gsap.quickTo(node, "rotationX", { duration: 0.4, ease: "power2.out" });
    const ry = gsap.quickTo(node, "rotationY", { duration: 0.4, ease: "power2.out" });
    gsap.set(node, { transformPerspective: 700 });
    const move = (e: PointerEvent) => {
      const r = node.getBoundingClientRect();
      ry(((e.clientX - r.left) / r.width - 0.5) * 10);
      rx(-((e.clientY - r.top) / r.height - 0.5) * 10);
    };
    const leave = () => {
      rx(0);
      ry(0);
    };
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerleave", leave);
    return () => {
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerleave", leave);
      gsap.set(node, { clearProps: "transform" });
    };
  }, []);
  return (
    <div ref={el} className={className}>
      {children}
    </div>
  );
}

interface Alternative {
  approach: (typeof APPROACHES)[number];
  job: AiJob | null;
  quality: QualityReport | null;
  error?: string;
}

interface Props {
  designId: string;
  style: string;
  /** Cambia cuando el diseno o la habitacion cambian: se vuelve a calificar. */
  revisionKey: string;
  busy: boolean;
  onHighlight: (ids: string[]) => void;
  onError: (text: string) => void;
}

/** Pestana Calidad: calificacion de 0 a 100 con cada regla explicada y 3 distribuciones alternativas de la IA. */
export function QualityPanel({ designId, style, revisionKey, busy, onHighlight, onError }: Props) {
  const [report, setReport] = useState<QualityReport | null>(null);
  const [alts, setAlts] = useState<Alternative[] | null>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .quality(designId)
      .then((r) => !cancelled && setReport(r))
      .catch((e) => !cancelled && onError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [designId, revisionKey, onError]);

  // Las reglas entran una tras otra (una sola vez por calificacion)
  useLayoutEffect(() => {
    if (!list.current || !report || reduceMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from(list.current!.children, { opacity: 0, y: 10, duration: 0.45, ease: "power2.out", stagger: 0.06, delay: 0.25 });
    }, list);
    return () => ctx.revert();
  }, [report]);

  useEffect(() => () => onHighlight([]), [onHighlight]);

  // Sigue las 3 distribuciones hasta que terminen y califica cada version nueva
  useEffect(() => {
    if (!alts || alts.every((a) => !a.job || a.job.status === "completado" || a.job.status === "fallido")) return;
    const t = setInterval(async () => {
      const next = await Promise.all(
        alts.map(async (a) => {
          if (!a.job || a.job.status === "completado" || a.job.status === "fallido") return a;
          const job = await api.aiJob(a.job.id).catch(() => a.job);
          if (job?.status === "completado" && job.result?.newDesignId) {
            const quality = await api.quality(job.result.newDesignId).catch(() => null);
            return { ...a, job, quality };
          }
          return { ...a, job };
        }),
      );
      setAlts(next);
    }, 2500);
    return () => clearInterval(t);
  }, [alts]);

  const propose = async () => {
    const started = await Promise.all(
      APPROACHES.map(async (approach) => {
        try {
          return { approach, job: await api.aiDesign(designId, style, approach.note), quality: null } as Alternative;
        } catch (e) {
          return { approach, job: null, quality: null, error: errorText(e) } as Alternative;
        }
      }),
    );
    setAlts(started);
  };

  const running = !!alts && alts.some((a) => a.job && a.job.status !== "completado" && a.job.status !== "fallido");

  return (
    <section className={styles.panel}>
      <h3 className={styles.title}>Calidad del diseño</h3>
      {!report ? (
        <p className={styles.hint}>Calificando…</p>
      ) : (
        <>
          <div className={styles.head}>
            <Gauge score={report.score} verdict={report.verdict} />
            <div>
              <p className={styles.verdict}>{report.verdict}</p>
              <p className={styles.hint}>
                Además de válido, ¿se siente bien? Pasa el mouse por una regla para ver en 3D los muebles que toca. Es una ayuda: no bloquea nada.
              </p>
            </div>
          </div>
          <ul ref={list} className={styles.rules}>
            {report.items.map((item, i) => (
              <li key={`${item.id}-${i}`}>
                <button
                  type="button"
                  className={`${styles.rule} ${styles[item.status] ?? ""}`}
                  onMouseEnter={() => onHighlight(item.instanceIds)}
                  onMouseLeave={() => onHighlight([])}
                  onFocus={() => onHighlight(item.instanceIds)}
                  onBlur={() => onHighlight([])}
                  aria-label={`${item.title}: ${STATUS_TEXT[item.status]}. ${item.detail}`}
                >
                  <span className={styles.dot} aria-hidden="true" />
                  <span className={styles.ruleBody}>
                    <span className={styles.ruleTitle}>
                      {item.title}
                      <span className={styles.badge}>{STATUS_TEXT[item.status]}</span>
                    </span>
                    <span className={styles.ruleDetail}>{item.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className={styles.alts}>
        <h4>Otras 3 distribuciones con IA</h4>
        <p className={styles.hint}>
          La IA arma 3 versiones nuevas del cuarto con ideas distintas; el motor valida cada mueble y aquí ves su calificación para comparar. Esta versión no se toca. Son 3 llamadas a la IA.
        </p>
        <button type="button" className={styles.primary} disabled={busy || running} onClick={() => void propose()}>
          {running ? "Diseñando 3 distribuciones…" : "Proponer 3 distribuciones"}
        </button>
        {alts && (
          <div className={styles.cards}>
            {alts.map((a) => {
              const done = a.job?.status === "completado";
              const failed = a.job?.status === "fallido" || !!a.error;
              const newId = a.job?.result?.newDesignId;
              return (
                <TiltCard key={a.approach.id} className={styles.card}>
                  <span className={styles.cardTitle}>{a.approach.title}</span>
                  {failed ? (
                    <span className={styles.bad}>{a.error ?? a.job?.error ?? "La IA falló"}</span>
                  ) : done && a.quality ? (
                    <>
                      <span className={styles.cardScore}>{a.quality.score}</span>
                      <span className={styles.hint}>{a.quality.verdict}</span>
                      {newId && (
                        <Link className={styles.open} href={`/designs/${encodeURIComponent(newId)}`}>
                          Abrir esta versión
                        </Link>
                      )}
                    </>
                  ) : (
                    <span className={styles.hint}>{a.job?.message ?? "En cola"}…</span>
                  )}
                </TiltCard>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
