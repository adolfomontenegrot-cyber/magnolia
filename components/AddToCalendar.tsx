import { googleCalendarUrl, icsPath } from "@/lib/calendar";
import type { Booking } from "@/lib/db";
import { emailReady } from "@/lib/email";

/** Botones para guardar la reserva en el calendario del teléfono.
 *  La compra se informa a Meta solo desde el servidor (API de Conversiones): esta página lleva el enlace privado de la reserva. */
export default function AddToCalendar({ b, maka = false }: { b: Booking; maka?: boolean }) {
  const btn = maka ? "mk-btn mk-btn-line" : "btn btn-ghost";
  return (
    <div style={{ marginTop: 16, display: "grid", gap: 10, justifyItems: "center" }}>
      <b>Agrégala a tu calendario</b>
      <div className={maka ? "mk-ctas" : "ctas"} style={{ justifyContent: "center" }}>
        <a className={btn} href={icsPath(b.id)}>iPhone / Outlook</a>
        <a className={btn} href={googleCalendarUrl(b)} target="_blank" rel="noopener">Google Calendar</a>
      </div>
      {b.email && emailReady() && <small className={maka ? undefined : "muted"} style={maka ? { color: "var(--mk-muted)" } : undefined}>También te lo enviamos a {b.email}.</small>}
    </div>
  );
}
