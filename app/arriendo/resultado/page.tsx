import type { Metadata } from "next";
import Link from "next/link";
import AddToCalendar from "@/components/AddToCalendar";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { CLINIC_ADDRESS } from "@/lib/clinic";
import { getBooking } from "@/lib/db";
import { describeResult, syncFromReturn } from "@/lib/result";
import { clp, formatDateLong, todayCL } from "@/lib/time";
import { retryPayment } from "@/app/reservar/actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu arriendo · Magnolia Derm", robots: { index: false, follow: false } };

type SP = { b?: string; payment_id?: string; collection_id?: string };

export default async function ResultadoArriendo({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await syncFromReturn(sp);
  const found = sp.b ? await getBooking(sp.b) : null;
  const b = found?.kind === "arriendo" ? found : null;
  const { kind, title, text } = describeResult(b, "arriendo");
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
                <div><dt>Arriendo</dt><dd>Box Magnolia Derm</dd></div>
                <div><dt>Día</dt><dd>{formatDateLong(b.date)}</dd></div>
                <div><dt>Horario</dt><dd>{b.start} a {b.end}</dd></div>
                <div><dt>Dónde</dt><dd>{CLINIC_ADDRESS}</dd></div>
                <div><dt>A nombre de</dt><dd>{b.name}</dd></div>
                <div className="total"><dt>Total</dt><dd>{clp(b.price)}</dd></div>
              </dl>
            </div>
          )}
          {b && b.status === "confirmada" && b.date >= todayCL() && <AddToCalendar b={b} />}
          <div style={{ marginTop: 24 }}>
            {kind === "retry" && b
              ? <form action={retryPayment.bind(null, b.id)}><button className="btn btn-primary">Pagar {clp(b.price)}</button></form>
              : <Link className="btn btn-ghost" href="/arriendo">{kind === "done" ? "Arrendar otro bloque" : "Elegir otro horario"}</Link>}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
