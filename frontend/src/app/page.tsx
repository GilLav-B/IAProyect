"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, API_URL } from "@/lib/api";
import type { DesignState, DesignSummary, Product } from "@/lib/types";
import { AppMenu } from "@/components/AppMenu";
import { coverOf, DesignCard } from "@/components/DesignCard";
import { PlanDrawing } from "@/components/PlanDrawing";
import styles from "./page.module.css";

/** Inicio de Atmos: que es, el plano de ejemplo y los disenos mas recientes. Los proyectos completos estan en /proyectos. */
export default function Home() {
  const [recent, setRecent] = useState<{ design: DesignSummary; project: string }[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [hero, setHero] = useState<DesignState | null>(null);
  // Render del diseno del inicio (Blender o IA), si ya se hizo uno
  const [cover, setCover] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.projects().then((list) => Promise.all(list.map((p) => api.project(p.id)))), api.products()])
      .then(([details, catalog]) => {
        if (cancelled) return;
        setProducts(catalog);
        const all = details.flatMap((p) => p.designs.map((d) => ({ design: d, project: p.name })));
        setRecent(all.slice(-3).reverse());
        // El plano grande: el loft de ejemplo si existe; si no, la sala de ejemplo o el primer diseno
        const pick =
          details.find((p) => p.id === "proyecto_loft")?.designs[0] ??
          details.find((p) => p.id === "proyecto_ejemplo")?.designs[0] ??
          all[0]?.design;
        if (pick) {
          api.design(pick.id).then((s) => !cancelled && setHero(s)).catch(() => {});
          api.aiJobs(pick.id).then((jobs) => !cancelled && setCover(coverOf(jobs)?.url ?? null)).catch(() => {});
        }
      })
      .catch(() => !cancelled && setError(`No se pudo conectar con la API en ${API_URL}. Arranca el backend y recarga la pagina.`));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={styles.page}>
      <section className={`${styles.stage} ${cover ? styles.withPhoto : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- render servido por la API */}
        {cover && <img className={styles.stageImage} src={cover} alt="" aria-hidden="true" />}
        <header className={styles.bar}>
          <AppMenu />
          <Link href="/nuevo" className={styles.navButton}>
            Nuevo proyecto
          </Link>
        </header>

        <div className={styles.hero}>
          <div className={styles.heroText}>
            <h1>Disena tu espacio sobre medidas reales</h1>
            <p>
              Acomoda muebles en 3D, pide propuestas a la IA y revisa cuanto cuesta antes de comprar. Cada cambio se revisa contra
              puertas, ventanas, escaleras y tu presupuesto.
            </p>
            <div className={styles.heroActions}>
              <Link href="/proyectos" className={styles.primary}>
                Ver mis proyectos
              </Link>
              <Link href="/nuevo" className={styles.secondary}>
                Crear proyecto
              </Link>
            </div>
          </div>
          <figure className={styles.heroPlan}>
            {hero && products.length > 0 ? (
              <Link href={`/designs/${encodeURIComponent(hero.design.id)}`} aria-label={`Abrir ${hero.design.name}`}>
                <PlanDrawing state={hero} products={productMap} variant="hero" />
              </Link>
            ) : (
              <div className={styles.heroPlaceholder} />
            )}
            {hero && (
              <figcaption>
                {hero.room.name}, {(hero.room.length / 100).toFixed(2)} × {(hero.room.width / 100).toFixed(2)} m, {hero.objects.length} muebles.
                {cover ? " Atras, su render en Blender." : ""} Toca el plano para abrirlo.
              </figcaption>
            )}
          </figure>
        </div>
      </section>

      <section className={styles.recent}>
        <div className={styles.recentHead}>
          <h2>Disenos recientes</h2>
          <Link href="/proyectos">Ver todos los proyectos</Link>
        </div>
        {error && <p className={styles.error}>{error}</p>}
        {!recent && !error && <p className={styles.muted}>Cargando disenos…</p>}
        {recent?.length === 0 && (
          <p className={styles.empty}>
            Todavia no hay disenos. <Link href="/nuevo">Crea tu primer proyecto</Link> con las medidas de tu cuarto.
          </p>
        )}
        <ul className={styles.cards}>
          {recent?.map(({ design, project }) => (
            <li key={design.id}>
              <DesignCard design={design} products={productMap} projectName={project} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
