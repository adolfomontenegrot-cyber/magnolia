import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteChrome";
import { QuoteTable } from "@/components/PanelRecords";
import PrintButton from "@/components/PrintButton";
import { acceptQuotePublic } from "@/app/panel/records-actions";
import { CLINIC_ADDRESS } from "@/lib/clinic";
import { getPatient, getQuoteByToken, quoteExpires } from "@/lib/records";
import { formatDateLong, todayCL } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu presupuesto · Magnolia Derm", robots: { index: false, follow: false } };

export default async function PresupuestoPublico({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const q = await getQuoteByToken(token);
  if (!q) notFound();
  const p = await getPatient(q.patientId);
  const until = quoteExpires(q);
  const expired = until < todayCL();
  return (
    <>
      <div className="no-print"><SiteHeader compact /></div>
      <main className="wrap">
        <div className="quote-page">
          <section className="panel-box quote-doc">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-light" src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={145} height={44} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-dark" src="/brand/wordmark-white.svg" alt="Magnolia Derm" width={145} height={44} />
            <h1 style={{ fontSize: "2.2rem", margin: "12px 0 2px" }}>Presupuesto N° {q.number}</h1>
            <p className="muted" style={{ margin: "0 0 14px", borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>Plan de tratamiento personalizado · Magnolia Derm · {CLINIC_ADDRESS}</p>
            <p style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", margin: "0 0 12px" }}>
              <span>Paciente: <b>{p ? [p.firstName, p.lastName1, p.lastName2].filter(Boolean).join(" ") : "—"}</b></span>
              <span className="muted">{formatDateLong(q.date)}</span>
            </p>
            <QuoteTable items={q.items} total={q.total} />
            {q.note && <p style={{ whiteSpace: "pre-wrap" }}>{q.note}</p>}
            <p className="muted" style={{ fontSize: 13 }}>Presupuesto válido hasta el {formatDateLong(until).toLowerCase()}. Valores en pesos chilenos, IVA incluido.</p>
          </section>
          <div className="no-print" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18, alignItems: "center" }}>
            {q.status === "aceptado" ? <p className="msg ok" style={{ fontSize: 16 }}>Aceptaste este presupuesto. Te contactaremos para agendar.</p>
              : expired ? <p className="muted">Este presupuesto venció. Escríbenos y lo actualizamos.</p>
              : <form action={acceptQuotePublic.bind(null, token)}><button className="btn btn-primary">Acepto el presupuesto</button></form>}
            <PrintButton />
          </div>
        </div>
      </main>
    </>
  );
}
