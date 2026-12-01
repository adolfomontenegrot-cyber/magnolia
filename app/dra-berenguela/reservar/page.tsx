import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BookingFlow from "@/components/BookingFlow";
import { getProfessional, getSettings, getTreatment } from "@/lib/db";
import { availableGateways, onlineAmount, paymentsLive, simulationAllowed } from "@/lib/payments";
import { openDays } from "@/lib/slots";
import { MakaFooter, MakaHeader } from "../MakaChrome";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reserva tu evaluación · Dra. Makarena Berenguela" };

// Reserva directa con la Maka: sin elegir profesional, con la estética de su web.
export default async function ReservarMaka() {
  const [pro, t, settings] = await Promise.all([getProfessional("maka"), getTreatment("evaluacion"), getSettings()]);
  if (!pro || !pro.active || !t || !t.active) notFound();
  const days = await openDays(t, pro.id, settings);

  return (
    <>
      <MakaHeader />
      <main className="mk-section mk-booking" style={{ paddingTop: 48 }}>
        <div className="mk-wrap">
          <div className="mk-stack" style={{ gap: 12, marginBottom: 32, maxWidth: 640 }}>
            <p className="mk-eyebrow">Tu evaluación</p>
            <h1 className="mk-h2" style={{ fontSize: "clamp(38px, 6vw, 56px)" }}>Reserva tu evaluación.</h1>
            <p style={{ color: "var(--mk-text)" }}>
              {t.duration} minutos para conversar qué te preocupa, revisar tu rostro y armar un plan hecho para ti. Elige el día y la hora que te acomoden.
            </p>
          </div>
          <BookingFlow
            treatment={{ id: t.id, name: "Evaluación con la Dra. Berenguela", price: t.price, fromPrice: false, duration: t.duration }}
            deposit={onlineAmount(t, settings.deposit)}
            professionals={[{ id: pro.id, name: pro.name, title: pro.title }]}
            daysByPro={{ [pro.id]: days }}
            initialPro={pro.id}
            site="maka"
            holdMinutes={settings.holdMinutes}
            simulated={!paymentsLive() && simulationAllowed()}
            gateways={availableGateways()}
          />
        </div>
      </main>
      <MakaFooter />
    </>
  );
}
