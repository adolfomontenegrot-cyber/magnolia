"use client";
import { useEffect, useRef, useState } from "react";

/** fit "contain": la foto se ve entera (con el mismo fondo difuminado a los lados); "cover": llena el recuadro. */
export type Slide = { src: string; alt: string; caption?: string; pos?: string; fit?: "cover" | "contain" };

/**
 * Fotos de la portada que van cambiando solas (cada 5 s). Se detienen al pasar el mouse y respetan "reducir movimiento".
 * Las verticales se ven enteras sobre un fondo difuminado; con "Ampliar" se ven a pantalla completa.
 */
export default function HeroSlider({ slides }: { slides: Slide[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const n = slides.length;
  const go = (d: number) => setI(x => (x + d + n) % n);

  useEffect(() => {
    if (n < 2 || paused || open || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI(x => (x + 1) % n), 5000);
    return () => clearInterval(t);
  }, [n, paused, open]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <figure className="hero-photo slider" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} aria-roledescription="carrusel">
        {slides.map((s, k) => (
          <div key={s.src} className={`slide${k === i ? " on" : ""}`} aria-hidden={k !== i} onClick={() => setOpen(true)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {s.fit === "contain" && <img className="blur" src={s.src} alt="" loading={k === 0 ? "eager" : "lazy"} />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.src} alt={s.alt} className={s.fit === "contain" ? "contain" : undefined} style={{ objectPosition: s.fit === "contain" ? "center" : s.pos || "center" }} loading={k === 0 ? "eager" : "lazy"} />
          </div>
        ))}
        <button type="button" className="expand" onClick={() => setOpen(true)} aria-label="Ver la foto completa">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          Ampliar
        </button>
        {slides[i]?.caption && <figcaption>{slides[i].caption}</figcaption>}
        {n > 1 && (
          <div className="dots" role="tablist" aria-label="Fotos">
            {slides.map((s, k) => (
              <button key={s.src} type="button" role="tab" aria-selected={k === i} aria-label={`Foto ${k + 1}: ${s.caption || s.alt}`} onClick={() => setI(k)} />
            ))}
          </div>
        )}
      </figure>

      <dialog ref={dialog} className="lightbox" onClose={() => setOpen(false)} onClick={e => { if (e.target === dialog.current) setOpen(false); }} aria-label="Foto completa">
        {open && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={slides[i].src} alt={slides[i].alt} />
            {slides[i].caption && <p>{slides[i].caption}</p>}
            <button type="button" className="lb-close" onClick={() => setOpen(false)} aria-label="Cerrar">×</button>
            {n > 1 && <>
              <button type="button" className="lb-nav prev" onClick={() => go(-1)} aria-label="Foto anterior">‹</button>
              <button type="button" className="lb-nav next" onClick={() => go(1)} aria-label="Foto siguiente">›</button>
            </>}
          </>
        )}
      </dialog>
    </>
  );
}
