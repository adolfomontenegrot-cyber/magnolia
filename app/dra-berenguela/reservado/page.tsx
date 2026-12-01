import type { Metadata } from "next";
import Link from "next/link";
import AddToCalendar from "@/components/AddToCalendar";
import ReminderOptIn from "@/components/ReminderOptIn";
import { retryPayment } from "@/app/reservar/actions";
import { CLINIC_ADDRESS } from "@/lib/clinic";
import { getBooking } from "@/lib/db";
import { describeResult, syncFromReturn } from "@/lib/result";
import { clp, formatDateLong, todayCL } from "@/lib/time";
import { MakaFooter, MakaHeader } from "../MakaChrome";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu reserva · Dra. Makarena Berenguela" };

type SP = { b?: string; payment_id?: string; collection_id?: string };

// Confirmación de la reserva hecha desde la web de la Maka, con su estética.
export default async function ReservadoMaka({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await syncFromReturn(sp);
  const b = sp.b ? await getBooking(sp.b) : null;
  const { kind, title, text } = describeResult(b, "maka");

  return (
    <>
      <MakaHeader />
      <main className="mk-section mk-booking" style={{ paddingTop: 56 }}>
        <div className="mk-wrap" style={{ maxWidth: 680 }}>
          <div className="mk-stack" style={{ gap: 16, textAlign: "center", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/maka/logo-mb.png" alt="" width={64} height={60} />
            <h1 className="mk-h2">{title}</h1>
            <p style={{ color: "var(--mk-text)", maxWidth: 520 }}>{text}</p>
          </div>

          {b && (
            <div className="panel-box summary" style={{ marginTop: 32 }}>
              <dl>
                <div><dt>Evaluación con</dt><dd>{b.professionalName || "Dra. Makarena Berenguela"}</dd></div>
                <div><dt>Día y hora</dt><dd>{formatDateLong(b.date)}, {b.start}</dd></div>
                <div><dt>Dónde</dt><dd>{CLINIC_ADDRESS}</dd></div>
                <div><dt>Nombre</dt><dd>{b.name}</dd></div>
                <div className="total"><dt>Abono</dt><dd>{clp(b.deposit)}</dd></div>
              </dl>
            </div>
          )}
          {b && b.status === "confirmada" && b.date >= todayCL() && <AddToCalendar b={b} maka />}
          {b && b.status === "confirmada" && b.date >= todayCL() && <ReminderOptIn bookingId={b.id} />}

          <div className="mk-ctas" style={{ justifyContent: "center", marginTop: 28 }}>
            {kind === "retry" && b
              ? <form action={retryPayment.bind(null, b.id)}><button className="mk-btn">Pagar abono de {clp(b.deposit)}</button></form>
              : kind === "rebook" || kind === "missing"
                ? <Link className="mk-btn" href="/dra-berenguela/reservar">Elegir otra hora</Link>
                : <Link className="mk-btn mk-btn-line" href="/dra-berenguela">Volver a la página</Link>}
          </div>
        </div>
      </main>
      <MakaFooter />
    </>
  );
}
