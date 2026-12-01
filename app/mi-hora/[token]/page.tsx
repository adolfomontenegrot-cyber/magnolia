import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import QuickBook from "@/components/QuickBook";
import { getSettings } from "@/lib/db";
import { availableGateways } from "@/lib/payments";
import { patientByQuickToken, quickOptions } from "@/lib/records";
import { addDays, clp, todayCL } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu próxima sesión · Magnolia Derm", robots: { index: false, follow: false } };

export default async function MiHoraToken({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = await patientByQuickToken(token);
  const opts = p ? await quickOptions(p.id) : [];
  const s = await getSettings();
  const today = todayCL();
  const days = Array.from({ length: s.daysAhead }, (_, i) => addDays(today, i));
  return (
    <>
      <SiteHeader compact />
      <main className="wrap" style={{ maxWidth: 760, paddingBlock: "40px 72px" }}>
        {!p ? (
          <div className="panel-box"><h1 style={{ fontSize: "2rem" }}>Este link no es válido</h1><p className="muted"><a href="/mi-hora">Entra con tu RUT</a> o escríbenos.</p></div>
        ) : !opts.length ? (
          <div className="panel-box"><h1 style={{ fontSize: "2rem" }}>Hola {p.firstName}</h1><p className="muted">No vemos un tratamiento en curso para agendar en línea. Escríbenos y te ayudamos, o <a href="/reservar/evaluacion">agenda una evaluación</a>.</p></div>
        ) : (
          <>
            <h1 style={{ fontSize: "2.4rem", marginBottom: 6 }}>Hola {p.firstName}</h1>
            <p className="muted" style={{ marginTop: 0 }}>Elige qué quieres agendar y tu hora.</p>
            <QuickBook token={token} days={days} gateways={availableGateways()} options={opts.map(o => ({ ...o, note: o.withPlan ? "Incluida en tu plan: sin abono" : `Abono de ${clp(s.deposit)} online` }))} />
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
