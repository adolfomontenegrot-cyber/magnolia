import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import BookingFlow from "@/components/BookingFlow";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { getSettings, getTreatment, professionalsForTreatment } from "@/lib/db";
import { availableGateways, onlineAmount, paymentsLive, simulationAllowed } from "@/lib/payments";
import { ANY, openDays } from "@/lib/slots";
import { clp } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const t = await getTreatment((await params).id);
  if (!t) return {};
  const title = `${t.name} en Viña del Mar · Magnolia Derm`;
  const description = `${t.description} Reserva tu hora online.`;
  return { title, description, openGraph: { title, description, siteName: "Magnolia Derm", locale: "es_CL", type: "website", images: [{ url: "/brand/og-preview.png", width: 1200, height: 630 }] } };
}

export default async function ReservarPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> }) {
  const { id } = await params;
  const { p: wanted } = await searchParams;
  const t = await getTreatment(id);
  if (!t || !t.active) notFound();
  const [settings, pros] = await Promise.all([getSettings(), professionalsForTreatment(t.id)]);
  const daysByPro: Record<string, string[]> = { [ANY]: await openDays(t, ANY, settings) };
  for (const p of pros) daysByPro[p.id] = await openDays(t, p.id, settings);

  return (
    <>
      <SiteHeader compact />
      <main className="booking">
        <div className="wrap">
          <div className="crumbs"><Link href="/">Inicio</Link> / <Link href="/#tratamientos">Tratamientos</Link> / Reservar</div>
          <h1 style={{ fontSize: "clamp(2.4rem, 5vw, 3.6rem)", marginBottom: 6 }}>{t.name}</h1>
          <p className="muted" style={{ marginTop: 0, marginBottom: 24, maxWidth: "60ch" }}>
            {t.description}{" "}
            {t.was > t.price ? (
              <>
                <strong style={{ color: "var(--ink)" }}>{t.fromPrice ? "Desde " : ""}{clp(t.price)} reservando online</strong>{" "}
                <s style={{ opacity: .7 }}>en clínica {clp(t.was)}</s>{" "}
                <span className="pill confirmada" style={{ marginLeft: 4 }}>−{Math.round((1 - t.price / t.was) * 100)}% online</span>
              </>
            ) : (
              <>{t.fromPrice ? "Desde " : ""}{clp(t.price)}.</>
            )}
          </p>
          <BookingFlow
            treatment={{ id: t.id, name: t.name, price: t.price, fromPrice: t.fromPrice, duration: t.duration }}
            deposit={onlineAmount(t, settings.deposit)}
            professionals={pros.map(p => ({ id: p.id, name: p.name, title: p.title }))}
            daysByPro={daysByPro}
            initialPro={pros.some(p => p.id === wanted) ? wanted : undefined}
            holdMinutes={settings.holdMinutes}
            simulated={!paymentsLive() && simulationAllowed()}
            gateways={availableGateways()}
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
