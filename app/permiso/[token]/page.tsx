import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { getBooking, getShiftRequest } from "@/lib/db";
import { formatDateLong } from "@/lib/time";
import { respondShiftRequestAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Solicitud de permiso · Magnolia Derm", robots: { index: false, follow: false } };

export default async function PermisoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const req = await getShiftRequest(token);
  const booking = req ? await getBooking(req.bookingId) : null;

  const approve = respondShiftRequestAction.bind(null, token, "aprobada");
  const reject = respondShiftRequestAction.bind(null, token, "rechazada");

  return (
    <>
      <SiteHeader compact />
      <main className="wrap" style={{ maxWidth: 560, paddingBlock: "48px 72px" }}>
        {!req || !booking ? (
          <div className="panel-box">
            <h1 style={{ fontSize: "2rem", marginBottom: 8 }}>Esta solicitud no existe</h1>
            <p className="muted" style={{ margin: 0 }}>El enlace puede haber vencido o la cita ya fue eliminada.</p>
          </div>
        ) : (
          <div className="panel-box" style={{ display: "grid", gap: 16 }}>
            <div>
              <span className={`pill ${req.status === "aprobada" ? "confirmada" : req.status === "rechazada" ? "cancelada" : "pendiente_permiso"}`}>
                {req.status === "aprobada" ? "Permiso aprobado" : req.status === "rechazada" ? "Permiso rechazado" : "Solicitud pendiente"}
              </span>
              <h1 style={{ fontSize: "2rem", margin: "10px 0 6px" }}>Solicitud de uso de sillón</h1>
              <p className="muted" style={{ margin: 0 }}>
                <strong>{req.requesterName}</strong> pide permiso para agendar en tu turno protegido, {req.ownerName.split(" ")[0]}.
              </p>
            </div>

            <dl className="cm-dl">
              <div><dt>Día</dt><dd>{formatDateLong(booking.date)}</dd></div>
              <div><dt>Horario</dt><dd>{booking.start}–{booking.end}</dd></div>
              <div><dt>Paciente</dt><dd>{booking.name}</dd></div>
              <div><dt>Tratamiento</dt><dd>{booking.treatmentName}</dd></div>
              {booking.professionalName && <div><dt>Profesional</dt><dd>{booking.professionalName}</dd></div>}
              {booking.note && <div className="full"><dt>Nota</dt><dd>{booking.note}</dd></div>}
            </dl>

            {req.status === "pendiente" ? (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", paddingTop: 4 }}>
                <form action={approve} style={{ flex: 1, minWidth: 160 }}>
                  <button className="btn btn-primary" style={{ width: "100%" }}>Aprobar permiso</button>
                </form>
                <form action={reject} style={{ flex: 1, minWidth: 140 }}>
                  <button className="btn btn-ghost" style={{ width: "100%" }}>Rechazar</button>
                </form>
              </div>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                {req.status === "aprobada"
                  ? "La cita quedó confirmada en la agenda y sincronizada con Google Calendar."
                  : "La cita fue cancelada y el horario quedó libre nuevamente en tu turno."}
              </p>
            )}
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
