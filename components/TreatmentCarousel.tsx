"use client";
import Link from "next/link";
import { useState } from "react";
import { CATS, photoUrl } from "@/lib/catalog";
import { clp } from "@/lib/time";
import Carousel from "./Carousel";
import { CatIcon } from "./Icon";

export type CarouselTreatment = {
  id: string; name: string; cat: string; price: number; was: number; fromPrice: boolean; badge: string; photo: string;
};

// Título con la categoría en cursiva cuando se filtra: "Tratamientos de labios".
const TITLE: Record<string, [string, string]> = {
  evaluacion: ["Tu", "evaluación"],
  cosmetologia: ["Cosmetología y", "cuidado de la piel"],
  nariz: ["Rinomodelación", "sin cirugía"],
  labios: ["Tratamientos de", "labios"],
  armonizacion: ["Armonización", "facial"],
  toxina: ["Toxina", "botulínica"],
  pabellon: ["Procedimientos en", "pabellón"],
  dental: ["Estética", "dental"],
};

/**
 * Carrusel de tratamientos. title: título del grupo ("Tratamientos estéticos").
 * Con filtros y más de una categoría, muestra los filtros arriba.
 */
export default function TreatmentCarousel({ items, initialCat = "todos", title, id, filters = true }: {
  items: CarouselTreatment[]; initialCat?: string; title: [string, string]; id?: string; filters?: boolean;
}) {
  const [cat, setCat] = useState(items.some(t => t.cat === initialCat) ? initialCat : "todos");
  const list = items.filter(t => cat === "todos" || t.cat === cat);
  const chips = [["todos", "Todos"] as const, ...Object.entries(CATS)].filter(([k]) => k === "todos" || items.some(t => t.cat === k));
  const [a, b] = cat === "todos" ? title : TITLE[cat] || ["Tratamientos de", (CATS[cat] || "").toLowerCase()];

  const toolbar = filters && chips.length > 2 ? (
    <div className="chips tc-chips" role="group" aria-label="Filtrar por tipo">
      {chips.map(([k, label]) => (
        <button key={k} className="chip" aria-pressed={k === cat} onClick={() => setCat(k)}>{label}</button>
      ))}
    </div>
  ) : null;

  return (
    <Carousel id={id} heading={<>{a} <em>{b}</em></>} label={`${a} ${b}`} toolbar={toolbar} resetKey={cat}>
      {list.map((t, i) => {
        const pct = t.was > t.price ? Math.round((1 - t.price / t.was) * 100) : 0;
        const badgeText = t.badge || (pct >= 5 ? `−${pct}% online` : "");
        return (
          <Link key={t.id} href={`/reservar/${t.id}`} className="tc-card" aria-label={`${t.name}, ${t.fromPrice ? "desde " : ""}${clp(t.price)}. ${i + 1} de ${list.length}`}>
            <div className={`tc-photo${t.photo ? "" : ` visual v-${t.cat}`}`}>
              {t.photo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={photoUrl(t.photo)} alt="" loading={i < 2 ? "eager" : "lazy"} decoding="async" />
                : <CatIcon cat={t.cat} />}
              {badgeText && <span className="tc-badge">{badgeText}</span>}
            </div>
            <div className="tc-body">
              <h3>{t.name}</h3>
              <p className="tc-price">
                {t.fromPrice && <small>Desde </small>}{clp(t.price)}
                {t.was > t.price && <s>{clp(t.was)}</s>}
              </p>
              <span className="tc-cta">{pct >= 5 ? `Precio online (−${pct}%) · Reservar →` : "Reservar →"}</span>
            </div>
          </Link>
        );
      })}
    </Carousel>
  );
}
