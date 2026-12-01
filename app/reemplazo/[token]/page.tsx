import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteChrome";
import { getBooking, getOffer, getProfessional, getReplacement } from "@/lib/db";
import { formatDateLong } from "@/lib/time";
import { respond } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reemplazo · Magnolia Derm", robots: { index: false, follow: false } };

const RESULT: Record<string, string> = {
  tomada: "¡Listo! La paciente quedó contigo. Ya le avisamos del cambio y el evento se actualizó en Box Magnolia.",
  ya_tomada: "Gracias. Otra persona ya tomó este reemplazo.",
  no_puede: "Ya no estás libre a esa hora (tienes otra reserva o un evento en tu calendario), así que no pudimos asignártela.",
  anotado: "Anotado. Gracias por responder.",
  invalido: "Este enlace no es válido.",
};

// Página que abre el profesional desde el correo o la notificación para decir Sí o No.
export default async function Reemplazo({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ r?: string }> }) {
  const { token } = await params;
  const { r: result } = await searchParams;
  const offer = await getOffer(token);
  const rep = offer && await getReplacement(offer.replacementId);
  const b = rep && await getBooking(rep.bookingId);
  if (!offer || !rep || !b) notFound();
  const [me, from, takenBy] = await Promise.all([
    getProfessional(offer.professionalId),
    getProfessional(rep.fromProfessionalId),
    rep.takenBy ? getProfessional(rep.takenBy) : Promise.resolve(null),
  ]);
  const first = b.name.trim().split(/\s+/);
  const patient = first.length > 1 ? `${first[0]} ${first[first.length - 1][0]}.` : first[0];

  const message = result ? RESULT[result] || ""
    : rep.status === "tomada" ? (rep.takenBy === offer.professionalId ? RESULT.tomada : `Este reemplazo ya lo tomó ${takenBy ? takenBy.name : "otra persona"}.`)
    : rep.status === "cerrada" ? "Este reemplazo ya se resolvió."
    : offer.answer === "no" ? "Respondiste que no. Si cambiaste de opinión, puedes tomarla igual." : "";
  const canAnswer = rep.status === "abierta" || rep.status === "sin_reemplazo";

  return (
    <>
      <SiteHeader compact />
      <main className="wrap">
        <div className="result">
          <h1>Hola {me?.name.split(" ")[0] || ""}</h1>
          <p className="muted">{from?.name || "Un profesional"} no puede atender esta hora. ¿Puedes tomarla tú?</p>
          <div className="panel-box summary">
            <dl>
              <div><dt>Tratamiento</dt><dd>{b.treatmentName}</dd></div>
              <div><dt>Día</dt><dd>{formatDateLong(b.date)}</dd></div>
              <div><dt>Hora</dt><dd>{b.start} a {b.end}</dd></div>
              <div><dt>Paciente</dt><dd>{patient}</dd></div>
            </dl>
          </div>
          {message && <p className="msg ok" role="status" style={{ marginTop: 16 }}>{message}</p>}
          {canAnswer && (
            <div className="ctas" style={{ justifyContent: "center", marginTop: 20 }}>
              <form action={respond.bind(null, token, "si")}><button className="btn btn-primary">Sí, la atiendo</button></form>
              {offer.answer !== "no" && <form action={respond.bind(null, token, "no")}><button className="btn btn-ghost">No puedo</button></form>}
            </div>
          )}
          <p className="muted" style={{ fontSize: 12, marginTop: 20 }}>El primero que dice que sí se queda con la paciente.</p>
        </div>
      </main>
    </>
  );
}
