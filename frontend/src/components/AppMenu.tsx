"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./AppMenu.module.css";

const LINKS: { href: string; label: string; hint: string }[] = [
  { href: "/", label: "Inicio", hint: "Que es Atmos y el diseno de ejemplo" },
  { href: "/proyectos", label: "Proyectos", hint: "Tus proyectos y sus disenos" },
  { href: "/nuevo", label: "Nuevo proyecto", hint: "Empieza con las medidas de tu cuarto" },
];

/**
 * Boton de menu + marca Atmos. El menu se despliega de lado (panel lateral) en todas las paginas.
 * Esc o clic afuera lo cierran; al abrir, el foco va al primer enlace.
 */
export function AppMenu({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const firstLink = useRef<HTMLAnchorElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstLink.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const active = (href: string) => (href === "/" ? pathname === "/" : pathname?.startsWith(href));

  return (
    <>
      <div className={styles.brandRow}>
        <button
          ref={button}
          type="button"
          className={styles.menuButton}
          aria-label="Abrir menu"
          aria-expanded={open}
          aria-controls="menu-atmos"
          onClick={() => setOpen(true)}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h10" />
          </svg>
        </button>
        <Link href="/" className={compact ? styles.wordmarkSmall : styles.wordmark}>
          Atmos
        </Link>
      </div>

      <div className={open ? styles.overlayOpen : styles.overlay} onClick={() => setOpen(false)} aria-hidden="true" />
      <nav id="menu-atmos" className={open ? styles.drawerOpen : styles.drawer} aria-label="Menu principal" aria-hidden={!open}>
        <div className={styles.drawerHead}>
          <span className={styles.wordmark}>Atmos</span>
          <button type="button" className={styles.close} aria-label="Cerrar menu" onClick={() => setOpen(false)} tabIndex={open ? 0 : -1}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <ul className={styles.links}>
          {LINKS.map((l, i) => (
            <li key={l.href}>
              <Link
                ref={i === 0 ? firstLink : undefined}
                href={l.href}
                className={active(l.href) ? styles.linkOn : styles.link}
                aria-current={active(l.href) ? "page" : undefined}
                tabIndex={open ? 0 : -1}
                onClick={() => setOpen(false)}
              >
                <span className={styles.linkLabel}>{l.label}</span>
                <span className={styles.linkHint}>{l.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className={styles.drawerFoot}>Diseno de interiores sobre medidas reales. Cada cambio se revisa contra puertas, ventanas, escaleras y presupuesto.</p>
      </nav>
    </>
  );
}
