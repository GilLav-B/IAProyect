"use client";

import { useEffect, useState } from "react";
import { api, ApiError, API_URL } from "@/lib/api";
import type { AiJob, CatalogMaterial, RenderOptions } from "@/lib/types";
import { ImageEditor } from "./ImageEditor";
import type { Shot, ViewMode } from "./scene/RoomScene";
import styles from "./RenderStudio.module.css";

const CAPTION = "Imagen de referencia generada por IA. No representa medidas ni productos exactos.";

const TIMES: { id: NonNullable<RenderOptions["timeOfDay"]>; label: string }[] = [
  { id: "manana", label: "Mañana" },
  { id: "mediodia", label: "Mediodía" },
  { id: "atardecer", label: "Atardecer" },
  { id: "noche", label: "Noche" },
];
const MOODS: { id: NonNullable<RenderOptions["mood"]>; label: string; hint: string }[] = [
  { id: "natural", label: "Natural", hint: "Colores reales, sin filtros" },
  { id: "calido", label: "Cálido", hint: "Tonos ámbar, acogedor" },
  { id: "editorial", label: "Editorial", hint: "Revista de arquitectura" },
  { id: "nordico", label: "Nórdico", hint: "Luminoso, difuso y frío" },
];
const FIDELITIES: { id: NonNullable<RenderOptions["fidelity"]>; label: string; hint: string }[] = [
  { id: "estricta", label: "Estricta", hint: "Igual al 3D: no agrega nada" },
  { id: "equilibrada", label: "Equilibrada", hint: "Mismos muebles, materiales más ricos" },
  { id: "creativa", label: "Creativa", hint: "Agrega decoración pequeña (cojines, libros…)" },
];
const FORMATS: { id: NonNullable<RenderOptions["format"]>; label: string }[] = [
  { id: "horizontal", label: "Horizontal" },
  { id: "cuadrado", label: "Cuadrado" },
  { id: "vertical", label: "Vertical" },
];

const isDone = (j: AiJob | null) => j?.status === "completado" || j?.status === "fallido";

function errorText(e: unknown) {
  if (e instanceof ApiError) return typeof e.body === "string" ? e.body : `La API respondio ${e.status}`;
  if (e instanceof TypeError) return `No se pudo conectar con la API en ${API_URL}.`;
  return String(e);
}

/** Sigue el trabajo de IA hasta que termine (SSE; si se cae, consulta cada 2 s). */
function useJob() {
  const [job, setJob] = useState<AiJob | null>(null);
  const runningId = job && !isDone(job) ? job.id : null;
  useEffect(() => {
    if (!runningId) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const source = new EventSource(api.aiEventsUrl(runningId));
    source.onmessage = (ev) => setJob(JSON.parse(ev.data) as AiJob);
    source.onerror = () => {
      source.close();
      timer ??= setInterval(() => api.aiJob(runningId).then(setJob).catch(() => {}), 2000);
    };
    return () => {
      source.close();
      if (timer) clearInterval(timer);
    };
  }, [runningId]);
  return [job, setJob] as const;
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | undefined; options: { id: T; label: string; hint?: string }[]; onChange: (v: T | undefined) => void }) {
  return (
    <div className={styles.group} role="group" aria-label={label}>
      <span className={styles.groupLabel}>{label}</span>
      <div className={styles.pills}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            title={o.hint}
            aria-pressed={value === o.id}
            className={value === o.id ? styles.pillOn : styles.pill}
            onClick={() => onChange(value === o.id && label === "Hora del día" ? undefined : o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Antes / despues: la captura del visor 3D y el render, con un deslizador. */
function BeforeAfter({ before, after }: { before: string; after: string }) {
  const [pos, setPos] = useState(50);
  return (
    <div className={styles.compare}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagenes servidas por la API */}
      <img src={after} alt="Render con IA" />
      <div className={styles.compareBefore} style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- imagenes servidas por la API */}
        <img src={before} alt="Captura del visor 3D" />
      </div>
      <span className={styles.compareLine} style={{ left: `${pos}%` }} aria-hidden="true" />
      <span className={styles.tagLeft}>Visor 3D</span>
      <span className={styles.tagRight}>Render IA</span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        className={styles.compareRange}
        aria-label="Comparar visor 3D y render"
      />
    </div>
  );
}

interface Props {
  designId: string;
  objectCount: number;
  busy: boolean;
  view: ViewMode;
  onView: (view: ViewMode) => void;
  capture: () => Promise<Shot | null>;
  /** Se aplicaron cambios al diseno (desde una edicion): recargar. */
  onApplied: (applied: number) => void;
  onError: (text: string) => void;
}

/**
 * La edicion pedida tambien es un cambio del diseno real: se manda al chat del editor (la IA propone y el motor valida
 * cada cambio) y el usuario decide si lo aplica. Asi la imagen y el diseno no se separan.
 */
function DesignHint({ designId, message, reason, onApplied, onError }: { designId: string; message: string; reason: string; onApplied: (n: number) => void; onError: (t: string) => void }) {
  const [chat, setChat] = useJob();
  const [applied, setApplied] = useState<number | null>(null);
  const running = !!chat && !isDone(chat);
  const result = chat?.status === "completado" ? chat.result : null;
  const apply = async () => {
    if (!chat) return;
    try {
      const r = await api.aiApply(chat.id);
      setApplied(r.applied);
      onApplied(r.applied);
    } catch (e) {
      onError(errorText(e));
    }
  };
  return (
    <div className={styles.hintBox}>
      <strong>Esto también es un cambio del diseño</strong>
      <span className={styles.hint}>
        {reason} Si lo aplicas al diseño, el motor lo valida (que quepa, que no tape puertas) y el presupuesto se actualiza: &ldquo;{message}&rdquo;
      </span>
      {applied !== null ? (
        <span className={styles.cost}>{applied > 0 ? `${applied} cambio(s) aplicado(s). Vuelve a generar el render para verlo.` : "El motor no aceptó ningún cambio."}</span>
      ) : result ? (
        <div className={styles.actions}>
          <span className={styles.hint}>
            {result.summary} El motor aceptaría {result.applicable ?? 0} de {result.outcomes?.length ?? 0} cambios.
          </span>
          <button type="button" className={styles.primary} disabled={!result.applicable} onClick={() => void apply()}>
            Aplicar al diseño
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={styles.secondary}
          disabled={running}
          onClick={() => api.aiChat(designId, message).then(setChat).catch((e) => onError(errorText(e)))}
        >
          {running ? "Revisando con el motor…" : "Revisar cambio en el diseño"}
        </button>
      )}
      {chat?.status === "fallido" && <span className={styles.error}>{chat.error}</span>}
    </div>
  );
}

/**
 * Estudio de render: convierte la vista 3D en fotos realistas con la hora, el ambiente, la fidelidad, el formato y el
 * numero de variantes que elijas. Muestra antes / despues y permite ampliar 2x. Cada variante es una imagen que cuesta.
 */
export function RenderStudio({ designId, objectCount, busy, view, onView, capture, onApplied, onError }: Props) {
  const [opts, setOpts] = useState<RenderOptions>({ mood: "natural", fidelity: "estricta", format: "horizontal", variants: 1 });
  const [note, setNote] = useState("");
  const [last, setLast] = useState<AiJob | null>(null);
  const [picked, setPicked] = useState(0);
  const [compare, setCompare] = useState(true);
  const [bigUrl, setBigUrl] = useState<{ job: string; index: number; url: string } | null>(null);
  const [enlarging, setEnlarging] = useState(false);
  const [editing, setEditing] = useState<{ jobId: string; index: number; url: string } | null>(null);
  const [materials, setMaterials] = useState<CatalogMaterial[]>([]);
  const [job, setStarted] = useJob();
  const running = !!job && !isDone(job);

  useEffect(() => {
    let cancelled = false;
    api
      .aiJobs(designId)
      .then((jobs) => !cancelled && setLast(jobs.find((j) => j.type === "imagen" && j.status === "completado") ?? null))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [designId]);

  useEffect(() => {
    api.materials().then(setMaterials).catch(() => {});
  }, []);

  const set = (patch: Partial<RenderOptions>) => setOpts((o) => ({ ...o, ...patch }));

  const submitEdit = async (e: { mask: string; instruction: string; materialId?: string }) => {
    if (!editing) return;
    try {
      const started = await api.aiEditImage(designId, { sourceJobId: editing.jobId, index: editing.index, mask: e.mask, instruction: e.instruction, materialId: e.materialId });
      setPicked(0);
      setCompare(true);
      setEditing(null);
      setStarted(started);
    } catch (err) {
      onError(errorText(err));
    }
  };
  const n = opts.variants ?? 1;

  const render = async () => {
    try {
      const shot = await capture();
      if (!shot?.image) return onError("No se pudo capturar la vista 3D.");
      setPicked(0);
      setStarted(await api.aiRender(designId, shot.image, note.trim(), shot.visible, undefined, opts));
    } catch (e) {
      onError(errorText(e));
    }
  };

  const free = async () => {
    try {
      setPicked(0);
      setStarted(await api.aiImage(designId, note.trim() || undefined, opts));
    } catch (e) {
      onError(errorText(e));
    }
  };

  const enlarge = async (shownJob: AiJob, index: number) => {
    setEnlarging(true);
    try {
      const r = await api.aiUpscale(shownJob.id, index);
      setBigUrl({ job: shownJob.id, index, url: r.url });
    } catch (e) {
      onError(errorText(e));
    } finally {
      setEnlarging(false);
    }
  };

  const shown = job?.status === "completado" ? job : job && !isDone(job) ? null : last;
  const variants = shown?.result?.variants ?? (shown?.result?.imageUrl ? [shown.result.imageUrl] : []);
  const current = variants[Math.min(picked, variants.length - 1)];
  const before = shown?.result?.captureUrl;
  const disabled = objectCount === 0 || busy || running;

  return (
    <div className={styles.studio}>
      <h4>Estudio de render</h4>
      <span className={styles.hint}>
        La IA convierte lo que ves en el visor en una foto realista, con los muebles en el mismo lugar. Para la foto más creíble usa la vista{" "}
        <strong>Foto</strong> (altura de los ojos).
      </span>
      {view !== "foto" && (
        <button type="button" className={styles.link} onClick={() => onView("foto")}>
          Cambiar a vista Foto
        </button>
      )}

      <Choice label="Hora del día" value={opts.timeOfDay ?? undefined} options={TIMES} onChange={(timeOfDay) => set({ timeOfDay })} />
      <Choice label="Ambiente" value={opts.mood ?? undefined} options={MOODS} onChange={(mood) => set({ mood })} />
      <Choice label="Fidelidad" value={opts.fidelity ?? undefined} options={FIDELITIES} onChange={(fidelity) => set({ fidelity })} />
      <Choice label="Formato" value={opts.format ?? undefined} options={FORMATS} onChange={(format) => set({ format })} />
      <div className={styles.group} role="group" aria-label="Variantes">
        <span className={styles.groupLabel}>Variantes</span>
        <div className={styles.pills}>
          {[1, 2, 3, 4].map((k) => (
            <button key={k} type="button" aria-pressed={n === k} className={n === k ? styles.pillOn : styles.pill} onClick={() => set({ variants: k })}>
              {k}
            </button>
          ))}
        </div>
      </div>
      <textarea
        className={styles.note}
        placeholder="Detalle opcional: ej. 'cortinas de lino cerradas a medias', 'luz de vela en la mesa'"
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={disabled} onClick={() => void render()}>
          {running ? "Generando…" : n > 1 ? `Generar ${n} renders de esta vista` : "Generar render de esta vista"}
        </button>
        <button type="button" className={styles.secondary} disabled={disabled} onClick={() => void free()} title="A partir de la descripción del diseño, sin usar la vista 3D">
          Imagen libre
        </button>
      </div>
      <span className={styles.cost}>
        {objectCount === 0 ? "Agrega muebles primero." : `Vas a generar ${n} ${n === 1 ? "imagen" : "imágenes"} con IA (cada una cuesta).`}
      </span>

      {job && !isDone(job) && (
        <div>
          <div className={styles.progress}>
            <div className={styles.progressFill} style={{ width: `${Math.max(5, job.progress)}%` }} />
          </div>
          <span className={styles.hint}>{job.message ?? "En cola"}…</span>
        </div>
      )}
      {job?.status === "fallido" && <p className={styles.error}>{job.error ?? "La IA falló"}</p>}

      {shown && current && (
        <figure className={styles.result}>
          {before && compare ? (
            <BeforeAfter before={`${API_URL}${before}`} after={`${API_URL}${current}`} />
          ) : (
            <a href={`${API_URL}${current}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen servida por la API */}
              <img src={`${API_URL}${current}`} alt="Imagen de referencia de cómo quedaría el cuarto" className={styles.main} />
            </a>
          )}
          {variants.length > 1 && (
            <div className={styles.variants} role="group" aria-label="Variantes generadas">
              {variants.map((v, i) => (
                <button key={v} type="button" aria-pressed={i === picked} className={i === picked ? styles.variantOn : styles.variant} onClick={() => setPicked(i)}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- imagen servida por la API */}
                  <img src={`${API_URL}${v}`} alt={`Variante ${i + 1}`} />
                </button>
              ))}
            </div>
          )}
          <div className={styles.actions}>
            {before && (
              <button type="button" className={styles.secondary} onClick={() => setCompare((c) => !c)}>
                {compare ? "Ver solo el render" : "Comparar con el 3D"}
              </button>
            )}
            <button
              type="button"
              className={styles.primary}
              disabled={running || busy}
              onClick={() => setEditing({ jobId: shown.id, index: Math.min(picked, variants.length - 1), url: `${API_URL}${current}` })}
            >
              Editar una zona
            </button>
            <button type="button" className={styles.secondary} disabled={enlarging} onClick={() => void enlarge(shown, picked)}>
              {enlarging ? "Ampliando…" : "Ampliar 2×"}
            </button>
            {bigUrl && bigUrl.job === shown.id && bigUrl.index === picked && (
              <a className={styles.link} href={`${API_URL}${bigUrl.url}`} target="_blank" rel="noreferrer" download>
                Descargar ampliada
              </a>
            )}
          </div>
          {shown.result?.edit && (
            <span className={styles.hint}>
              Edición: {shown.result.edit.instruction || "cambio de material"}. El deslizador compara contra la imagen anterior.
            </span>
          )}
          {shown.result?.designHint?.affectsDesign && shown.result.designHint.chatMessage && (
            <DesignHint
              key={shown.id}
              designId={designId}
              message={shown.result.designHint.chatMessage}
              reason={shown.result.designHint.reason}
              onApplied={onApplied}
              onError={onError}
            />
          )}
          <figcaption className={styles.caption}>{shown.result?.caption ?? CAPTION} Ampliar agranda la imagen con calidad, pero no agrega detalle nuevo.</figcaption>
        </figure>
      )}
      {editing && <ImageEditor src={editing.url} materials={materials} busy={running} onCancel={() => setEditing(null)} onSubmit={(e) => void submitEdit(e)} />}
    </div>
  );
}
