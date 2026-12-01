"use client";
import { Children, useEffect, useRef, useState } from "react";

/**
 * Carrusel que se desliza con el dedo: deja ver un pedazo de la tarjeta siguiente, tiene flechas en el computador
 * y puntos abajo para saber dónde vas. Cada hijo es una tarjeta (con la clase "tc-card").
 * resetKey: al cambiar (por ejemplo, un filtro), vuelve a la primera tarjeta.
 */
export default function Carousel({ heading, toolbar, label, id, resetKey, children }: {
  heading: React.ReactNode; toolbar?: React.ReactNode; label: string; id?: string; resetKey?: string; children: React.ReactNode;
}) {
  const count = Children.count(children);
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => { track.current?.scrollTo({ left: 0 }); setIndex(0); }, [resetKey]);

  // Qué tarjeta está a la vista (la más cercana al borde izquierdo).
  const onScroll = () => {
    const el = track.current;
    if (!el || !el.children.length) return;
    const cards = [...el.children] as HTMLElement[];
    const left = el.scrollLeft + el.offsetLeft;
    let best = 0;
    cards.forEach((c, i) => { if (Math.abs(c.offsetLeft - left) < Math.abs(cards[best].offsetLeft - left)) best = i; });
    // Al llegar al final, el último punto queda marcado aunque la tarjeta no alcance el borde.
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 4) best = cards.length - 1;
    setIndex(best);
  };
  const go = (i: number) => {
    const el = track.current;
    const card = el?.children[Math.max(0, Math.min(i, count - 1))] as HTMLElement | undefined;
    if (el && card) el.scrollTo({ left: card.offsetLeft - el.offsetLeft, behavior: "smooth" });
  };

  return (
    <div className="tc" id={id}>
      <div className="tc-head">
        <h2>{heading}</h2>
        {count > 1 && (
          <div className="tc-arrows">
            <button type="button" aria-label="Anterior" disabled={index === 0} onClick={() => go(index - 1)}>←</button>
            <button type="button" aria-label="Siguiente" disabled={index >= count - 1} onClick={() => go(index + 1)}>→</button>
          </div>
        )}
      </div>
      {toolbar}
      <div className="tc-track" ref={track} onScroll={onScroll} role="region" aria-roledescription="carrusel" aria-label={label}>
        {children}
      </div>
      {count > 1 && (
        <div className="tc-dots" role="group" aria-label="Ir a la tarjeta">
          {Array.from({ length: count }, (_, i) => (
            <button key={i} type="button" aria-label={`Tarjeta ${i + 1} de ${count}`} aria-current={i === index} onClick={() => go(i)} />
          ))}
        </div>
      )}
    </div>
  );
}
