import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { clinicWhatsapp } from "@/lib/clinic";
import { getBooking } from "@/lib/db";
import { describeResult, syncFromReturn } from "@/lib/result";
import AddToCalendar from "@/components/AddToCalendar";
import ReminderOptIn from "@/components/ReminderOptIn";
import { clp, formatDateLong, todayCL } from "@/lib/time";
import { retryPayment } from "../actions";

export const dynamic = "force-dynamic";

type SP = { b?: string; payment_id?: string; collection_id?: string };

export default async function Resultado({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await syncFromReturn(sp);
  const b = sp.b ? await getBooking(sp.b) : null;
  const { kind, title, text } = describeResult(b);
  const fullPaid = !!b && b.deposit >= b.price && b.deposit > 0;
  const waConfirm = b && b.status === "confirmada"
    ? clinicWhatsapp(`Hola Magnolia Derm, confirmo mi reserva de ${b.treatmentName} para el ${formatDateLong(b.date)} a las ${b.start} (Paciente: ${b.name}).`)
    : null;
  const action: React.ReactNode =
    kind === "retry" && b ? <form action={retryPayment.bind(null, b.id)}><button className="btn btn-primary">{fullPaid ? `Pagar ${clp(b.deposit)}` : `Pagar abono de ${clp(b.deposit)}`}</button></form>
    : kind === "rebook" && b ? <Link className="btn btn-primary" href={`/reservar/${b.treatmentId}`}>Elegir otra hora</Link>
    : kind === "missing" ? <Link className="btn btn-primary" href="/reservar">Ver tratamientos</Link>
    : <Link className="btn btn-ghost" href="/">Volver al inicio</Link>;

  return (
    <>
      <SiteHeader compact />
      <main className="wrap">
        <div className="result">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/symbol-accent.svg" alt="" width={80} height={80} style={{ marginBottom: 12 }} />
          <h1>{title}</h1>
          <p className="muted">{text}</p>
          {b && (
            <div className="panel-box summary">
              <dl>
                <div><dt>Tratamiento</dt><dd>{b.treatmentName}</dd></div>
                {b.professionalName && <div><dt>Te atiende</dt><dd>{b.professionalName}</dd></div>}
                <div><dt>Día y hora</dt><dd>{formatDateLong(b.date)}, {b.start}</dd></div>
                <div><dt>Paciente</dt><dd>{b.name}</dd></div>
                {b.deposit > 0 || b.source !== "rapida" ? (
                  fullPaid ? (
                    <>
                      <div className="total"><dt>Pagado online</dt><dd>{clp(b.deposit)}</dd></div>
                      <div><dt>En la clínica</dt><dd>$0 (ya está pagado)</dd></div>
                    </>
                  ) : (
                    <>
                      <div className="total"><dt>Abono</dt><dd>{clp(b.deposit)}</dd></div>
                      <div><dt>Pagas en la clínica</dt><dd>{clp(Math.max(0, b.price - b.deposit))}</dd></div>
                    </>
                  )
                ) : <div className="total"><dt>Pago</dt><dd>Incluida en tu plan</dd></div>}
              </dl>
            </div>
          )}
          {waConfirm && (
            <div style={{ marginTop: 16 }}>
              <a className="btn btn-primary" href={waConfirm.href} target="_blank" rel="noopener">
                Confirmar por WhatsApp
              </a>
            </div>
          )}
          {b && b.status === "confirmada" && b.date >= todayCL() && <AddToCalendar b={b} />}
          {b && b.status === "confirmada" && b.date >= todayCL() && <ReminderOptIn bookingId={b.id} />}
          <div style={{ marginTop: 24 }}>{action}</div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
