"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, API_URL } from "@/lib/api";
import type { Product, ProjectDetail } from "@/lib/types";
import { label } from "@/lib/units";
import { AppMenu } from "@/components/AppMenu";
import { DesignCard } from "@/components/DesignCard";
import styles from "./page.module.css";

const STYLES = ["moderno", "minimalista", "industrial", "japandi", "clasico"];

/** Todos los proyectos y sus disenos ya hechos, con busqueda y filtro por estilo. */
export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectDetail[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [style, setStyle] = useState<string | null>(null);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.projects().then((list) => Promise.all(list.map((p) => api.project(p.id)))), api.products()])
      .then(([details, catalog]) => {
        if (cancelled) return;
        setProjects(details);
        setProducts(catalog);
      })
      .catch(() => !cancelled && setError(`No se pudo conectar con la API en ${API_URL}. Arranca el backend y recarga la pagina.`));
    return () => {
      cancelled = true;
    };
  }, []);

  const q = query.trim().toLowerCase();
  const shown = (projects ?? [])
    .map((p) => ({
      ...p,
      designs: p.designs.filter(
        (d) => (!style || d.style === style) && (!q || d.name.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)),
      ),
    }))
    .filter((p) => p.designs.length > 0);
  const total = (projects ?? []).reduce((n, p) => n + p.designs.length, 0);
  const shownTotal = shown.reduce((n, p) => n + p.designs.length, 0);

  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <AppMenu />
        <Link href="/nuevo" className={styles.newButton}>
          Nuevo proyecto
        </Link>
      </header>

      <main className={styles.main}>
        <div className={styles.titleRow}>
          <h1>Proyectos</h1>
          {projects && (
            <span className={styles.count}>
              {projects.length} {projects.length === 1 ? "proyecto" : "proyectos"}, {total} {total === 1 ? "diseno" : "disenos"}
            </span>
          )}
        </div>

        <div className={styles.toolbar}>
          <label className={styles.search}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4 4" />
            </svg>
            <input type="search" placeholder="Buscar por proyecto o diseno" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar" />
          </label>
          <div className={styles.filters} role="group" aria-label="Filtrar por estilo">
            <button type="button" className={style === null ? styles.filterOn : styles.filter} aria-pressed={style === null} onClick={() => setStyle(null)}>
              Todos
            </button>
            {STYLES.map((s) => (
              <button key={s} type="button" className={style === s ? styles.filterOn : styles.filter} aria-pressed={style === s} onClick={() => setStyle(style === s ? null : s)}>
                {label(s)}
              </button>
            ))}
          </div>
        </div>

        {error && <p className={styles.error}>{error}</p>}
        {!projects && !error && <p className={styles.muted}>Cargando proyectos…</p>}
        {projects?.length === 0 && (
          <div className={styles.empty}>
            <h2>Todavia no hay proyectos</h2>
            <p>Empieza con las medidas de tu cuarto; despues acomodas muebles en 3D o le pides a la IA que lo disene.</p>
            <Link href="/nuevo" className={styles.newButton}>
              Crear proyecto
            </Link>
          </div>
        )}
        {projects && projects.length > 0 && shownTotal === 0 && (
          <p className={styles.muted}>
            Ningun diseno coincide con la busqueda.{" "}
            <button type="button" className={styles.linkButton} onClick={() => { setQuery(""); setStyle(null); }}>
              Quitar filtros
            </button>
          </p>
        )}

        {shown.map((p) => (
          <section key={p.id} className={styles.project}>
            <header className={styles.projectHead}>
              <h2>{p.name}</h2>
              <span className={styles.projectMeta}>
                {label(p.type)}, {p.designs.length} {p.designs.length === 1 ? "version" : "versiones"}
              </span>
            </header>
            <ul className={styles.cards}>
              {p.designs.map((d) => (
                <li key={d.id}>
                  <DesignCard design={d} products={productMap} index={(projects ?? []).find((x) => x.id === p.id)!.designs.findIndex((x) => x.id === d.id)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}
