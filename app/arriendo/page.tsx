import type { Metadata } from "next";
import RentalFlow from "@/components/RentalFlow";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { CLINIC_ADDRESS } from "@/lib/clinic";
import { getSettings } from "@/lib/db";
import { availableGateways } from "@/lib/payments";
import { rentalAvailability, rentalDays, rentalEnabled } from "@/lib/rental";
import { syncCalendars } from "@/lib/sync";
import { clp } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Arriendo de sillón · ALBAR", robots: { index: false, follow: false } };

// Página privada (no está enlazada en la web): se comparte con dentistas que quieren arrendar el sillón.
export default async function Arriendo() {
  await syncCalendars();
  const s = await getSettings();
  const on = await rentalEnabled(s);
  const [days, availability] = on ? await Promise.all([rentalDays(s), rentalAvailability(s)]) : [[], null];
  return (
    <>
      <SiteHeader compact />
      <main className="booking">
        <div className="wrap">
          <h1 style={{ fontSize: "clamp(2.4rem, 5vw, 3.6rem)", marginBottom: 6 }}>Arriendo de sillón</h1>
          <p className="muted" style={{ marginTop: 0, marginBottom: 24, maxWidth: "62ch" }}>
            Mira en el calendario las horas libres del sillón, elige el día, la hora de inicio y cuántas horas necesitas. Pagas online y el bloque queda tuyo al instante.
            {on && ` ${clp(s.rentalPrice)} por hora${s.rentalMinHours > 1 ? `, mínimo ${s.rentalMinHours} horas` : ""}.`} {CLINIC_ADDRESS}.
          </p>
          {on && availability
            ? <RentalFlow days={days} price={s.rentalPrice} minHours={s.rentalMinHours} holdMinutes={s.holdMinutes} availability={availability} gateways={availableGateways()} />
            : <p className="panel-box">El arriendo online no está disponible por ahora. Escríbenos para coordinar.</p>}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
