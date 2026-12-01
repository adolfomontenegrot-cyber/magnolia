import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteChrome";
import { getBooking } from "@/lib/db";
import { paymentsLive, simulationAllowed } from "@/lib/payments";
import { clp, formatDateLong } from "@/lib/time";
import { simulatePayment } from "@/app/reservar/actions";

export const dynamic = "force-dynamic";

// Reemplaza a Mercado Pago mientras no esté configurado MP_ACCESS_TOKEN.
export default async function PagoSimulado({ params }: { params: Promise<{ id: string }> }) {
  if (paymentsLive() || !simulationAllowed()) notFound();
  const { id } = await params;
  const b = await getBooking(id);
  if (!b) notFound();
  return (
    <>
      <SiteHeader compact />
      <main className="wrap">
        <div className="result">
          <div className="mock-banner">Pago de prueba: Mercado Pago aún no está conectado. Aquí no se cobra dinero real.</div>
          <h1>Pagar abono</h1>
          <p className="muted">{b.treatmentName} · {formatDateLong(b.date)}, {b.start}</p>
          <p style={{ fontSize: 36, fontWeight: 600, margin: "8px 0 24px" }}>{clp(b.deposit)}</p>
          <div className="ctas" style={{ justifyContent: "center" }}>
            <form action={simulatePayment.bind(null, b.id, true)}><button className="btn btn-primary">Simular pago aprobado</button></form>
            <form action={simulatePayment.bind(null, b.id, false)}><button className="btn btn-ghost">Simular pago rechazado</button></form>
          </div>
        </div>
      </main>
    </>
  );
}
