import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import QuickLookup from "@/components/QuickLookup";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agenda tu próxima sesión · Magnolia Derm", robots: { index: false, follow: false } };

export default function MiHora() {
  return (
    <>
      <SiteHeader compact />
      <main className="wrap" style={{ maxWidth: 520, paddingBlock: "48px 72px" }}>
        <h1 style={{ fontSize: "2.4rem", marginBottom: 6 }}>Agenda tu próxima sesión</h1>
        <p className="muted" style={{ marginTop: 0 }}>Si ya estás en tratamiento en Magnolia Derm, escribe tu RUT y elige tu hora en segundos.</p>
        <QuickLookup />
        <p className="muted" style={{ fontSize: 13, marginTop: 24 }}>¿Primera vez en Magnolia Derm? <a href="/reservar/evaluacion">Agenda tu evaluación</a>.</p>
      </main>
      <SiteFooter />
    </>
  );
}
